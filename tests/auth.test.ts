// Run: npx tsx --tsconfig tsconfig.app.json tests/auth.test.ts
import assert from 'node:assert/strict';
import { expectReject, loadRepos, mem, nationalIdFrom, registerVia, storageDump } from './_helpers';

async function main() {
  const r = await loadRepos();
  const { ADMIN_VERIFIER } = await import('../src/data/mock/users.mock');

  // ---- registration validation (every rule rejects with a Persian message) ----
  const email = 'ali@example.test';
  const otp = await r.auth.sendEmailOtp(email, 'register');
  assert.match(otp.demoCodeHint ?? '', /^\d{6}$/, 'mock OTP is a 6 digit code');
  await expectReject(r.auth.sendEmailOtp(email, 'register'), /صبر کنید/, 'resend cooldown');

  const base = {
    role: 'student' as const, schoolId: 'school-garous-01', username: 'ali_rezaei',
    nationalId: nationalIdFrom('123456789'), email, phoneNumber: '09123456789',
    emailOtpCode: otp.demoCodeHint!, password: 'Passw0rd!x',
  };
  await expectReject(r.auth.registerAccount({ ...base, username: 'a b' }), /نام کاربری/, 'bad username');
  await expectReject(r.auth.registerAccount({ ...base, nationalId: '1234567890' }), /کد ملی/, 'bad national id');
  await expectReject(r.auth.registerAccount({ ...base, email: 'nope' }), /ایمیل/, 'bad email');
  await expectReject(r.auth.registerAccount({ ...base, phoneNumber: '12345' }), /موبایل/, 'bad phone');
  await expectReject(r.auth.registerAccount({ ...base, password: 'short1' }), /رمز عبور/, 'short password');
  await expectReject(r.auth.registerAccount({ ...base, password: 'onlyletters' }), /رمز عبور/, 'password without digit');
  await expectReject(r.auth.registerAccount({ ...base, username: 'ADMIN' }), /قبلاً/, 'admin name is taken (case-insensitive)');
  await expectReject(r.auth.registerAccount({ ...base, schoolId: 'nope' }), /مدرسه/, 'unknown school');
  await expectReject(r.auth.registerAccount({ ...base, emailOtpCode: '000000' === otp.demoCodeHint ? '111111' : '000000' }), /کد تایید/, 'wrong otp');
  assert.equal(r.auth.getActiveSession(), null, 'failed registrations never create a session');

  // ---- success with Persian digits typed by the user ----
  const faDigits = (s: string) => s.replace(/\d/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[Number(d)]!);
  const created = await r.auth.registerAccount({
    ...base, nationalId: faDigits(base.nationalId), phoneNumber: faDigits('09123456789'), emailOtpCode: faDigits(otp.demoCodeHint!),
  });
  assert.equal(created.user.role, 'student');
  assert.equal(created.user.roleStatus, 'approved');
  assert.equal(created.user.profileCompleted, false, 'new accounts must finish the profile step');
  assert.equal(created.user.displayName, 'ali_rezaei');
  assert.equal(r.auth.getActiveSession()?.user.id, created.user.id);

  // The OTP is single use and the email is now taken.
  await expectReject(r.auth.registerAccount({ ...base, username: 'ali2' }), /قبلاً|کد تایید/, 'otp/email reuse');
  const avail = await r.auth.checkRegistrationAvailability({ username: 'ALI_REZAEI', email: 'x@y.zz' });
  assert.deepEqual(avail, { usernameTaken: true, emailTaken: false });

  // ---- SECURITY: nothing sensitive reaches browser storage ----
  const dump = storageDump();
  for (const secret of [base.nationalId, faDigits(base.nationalId), 'Passw0rd!x']) {
    assert.ok(!dump.includes(secret), `storage must not contain "${secret}"`);
  }
  assert.ok(!/nationalId/i.test(dump), 'no nationalId field anywhere in storage');
  assert.ok(dump.includes(ADMIN_VERIFIER), 'admin verifier (a salted hash) is kept unchanged');

  // ---- profile completion + update whitelist ----
  const { users } = r;
  const done = await users.updateProfile(created.user.id, {
    displayName: 'علی رضایی', gradeLevel: 'پایه دهم', className: '۱۰ ریاضی', bio: 'سلام', profileCompleted: true,
    // None of the following may be changed through a profile patch:
    role: 'principal', roleStatus: 'approved', username: 'hacker', schoolId: 'other', joinDate: '2000-01-01T00:00:00.000Z',
  } as never);
  assert.equal(done.displayName, 'علی رضایی');
  assert.equal(done.profileCompleted, true);
  assert.equal(done.role, 'student');
  assert.equal(done.username, 'ali_rezaei');
  assert.equal(done.schoolId, 'school-garous-01');
  assert.notEqual(done.joinDate, '2000-01-01T00:00:00.000Z');
  await expectReject(users.updateProfile(created.user.id, { displayName: 'x' }), /نام نمایشی/, 'short display name');
  const contact = await r.auth.getMyContactInfo();
  assert.ok(contact && contact.emailMasked.includes('•') && !contact.emailMasked.startsWith('ali@'), 'contact info is masked');
  assert.ok(!contact!.phoneMasked.includes('09123456789'));

  // ---- login / logout / throttling ----
  r.auth.logout();
  assert.equal(r.auth.getActiveSession(), null);
  await expectReject(r.auth.loginWithCredentials('ali_rezaei', 'wrong-pass1'), /نادرست/, 'wrong password');
  assert.equal((await r.auth.loginWithCredentials('ALI_REZAEI', 'Passw0rd!x')).user.id, created.user.id, 'login is case-insensitive on username');
  r.auth.logout();
  for (let i = 0; i < 5; i += 1) await expectReject(r.auth.loginWithCredentials('ghost_user', 'x'), /نادرست/, 'fail #' + i);
  await expectReject(r.auth.loginWithCredentials('ghost_user', 'x'), /ثانیه/, 'locked after 5 failures');
  await expectReject(r.auth.loginWithCredentials('ali_rezaei', 'wrong'), /نادرست/, 'other usernames are not locked');

  // ---- role approval flow: teacher is pending, then approved by the admin ----
  const teacher = await registerVia(r, 'teacher', 'teacher_one');
  assert.equal(teacher.user.roleStatus, 'pending');
  r.auth.logout();
  await r.auth.loginWithCredentials('admin', 'admin');
  const pending = await r.admin.listPendingRoleRequests('school-garous-01');
  const req = pending.find((p) => p.username === 'teacher_one');
  assert.ok(req && req.status === 'pending' && req.requestedRole === 'teacher');
  const adminId = r.auth.getActiveSession()!.user.id;
  assert.ok((await r.messaging.listNotifications(adminId)).some((n) => n.kind === 'role'), 'admin is notified of the request');
  await r.admin.resolveRoleRequest(req.id, 'approved');
  r.auth.logout();
  const t2 = await r.auth.loginWithCredentials('teacher_one', 'Passw0rd!x');
  assert.equal(t2.user.roleStatus, 'approved');
  assert.ok((await r.messaging.listNotifications(t2.user.id)).some((n) => n.title.includes('تایید')), 'user is told about the decision');

  // a non-principal cannot resolve requests
  const t3 = await registerVia(r, 'teacher', 'teacher_two');
  void t3;
  await expectReject(r.admin.resolveRoleRequest(req.id, 'rejected'), /اجازه/, 'teacher cannot approve');

  // ---- password change (own account) ----
  r.auth.logout();
  await r.auth.loginWithCredentials('ali_rezaei', 'Passw0rd!x');
  await expectReject(r.auth.changePassword('bad-current1', 'NewPassw0rd'), /رمز فعلی/, 'wrong current password');
  await expectReject(r.auth.changePassword('Passw0rd!x', 'weak'), /رمز جدید/, 'weak new password');
  await r.auth.changePassword('Passw0rd!x', 'NewPassw0rd');
  r.auth.logout();
  await expectReject(r.auth.loginWithCredentials('ali_rezaei', 'Passw0rd!x'), /نادرست/, 'old password is dead');
  await r.auth.loginWithCredentials('ali_rezaei', 'NewPassw0rd');

  // ---- password recovery (neutral answers, single-use code, no enumeration) ----
  r.auth.logout();
  const ghost = await r.auth.requestPasswordRecovery('nobody@example.test');
  const real = await r.auth.requestPasswordRecovery(email);
  assert.equal(ghost.messageFa, real.messageFa, 'identical message whether or not the email exists');
  assert.ok(ghost.accepted && real.accepted);
  await expectReject(r.auth.resetPassword('nobody@example.test', ghost.demoCodeHint!, 'Another1pass'), /کد تایید/, 'unknown email cannot reset');
  await expectReject(r.auth.resetPassword(email, '999999' === real.demoCodeHint ? '111111' : '999999', 'Another1pass'), /کد تایید/, 'wrong code');
  await expectReject(r.auth.resetPassword(email, real.demoCodeHint!, 'weak'), /رمز عبور/, 'weak password rejected');
  await r.auth.resetPassword(email, real.demoCodeHint!, 'Another1pass');
  await expectReject(r.auth.resetPassword(email, real.demoCodeHint!, 'Another2pass'), /کد تایید/, 'code is single use');
  await expectReject(r.auth.loginWithCredentials('ali_rezaei', 'NewPassw0rd'), /نادرست/, 'previous password rejected');
  await r.auth.loginWithCredentials('ali_rezaei', 'Another1pass');

  // OTP brute force: 5 wrong attempts burn the code
  r.auth.logout();
  const burn = await r.auth.sendEmailOtp('burn@example.test', 'register');
  for (let i = 0; i < 5; i += 1) {
    await expectReject(r.auth.registerAccount({ ...base, username: 'burner', email: 'burn@example.test', emailOtpCode: '000000' === burn.demoCodeHint ? '111111' : '000000' }), /کد تایید/, 'wrong otp');
  }
  await expectReject(r.auth.registerAccount({ ...base, username: 'burner', email: 'burn@example.test', emailOtpCode: burn.demoCodeHint! }), /تلاش|کد تایید/, 'code burned after 5 failures');

  // ---- concurrent submits with the same username must not create duplicates ----
  r.auth.logout();
  const o1 = await r.auth.sendEmailOtp('race1@example.test', 'register');
  const o2 = await r.auth.sendEmailOtp('race2@example.test', 'register');
  const mk = (e: string, c: string, id: string) => ({ ...base, username: 'race_user', email: e, emailOtpCode: c, nationalId: nationalIdFrom(id) });
  const outcomes = await Promise.allSettled([
    r.auth.registerAccount(mk('race1@example.test', o1.demoCodeHint!, '123456780')),
    r.auth.registerAccount(mk('race2@example.test', o2.demoCodeHint!, '987654321')),
  ]);
  assert.equal(outcomes.filter((o) => o.status === 'fulfilled').length, 1, 'exactly one concurrent registration wins');
  assert.equal((await r.users.listSchoolUsers('school-garous-01')).filter((u) => u.username === 'race_user').length, 1);

  // ---- admin credentials are untouched by everything above ----
  assert.equal((await r.auth.loginWithCredentials('admin', 'admin')).user.username, 'admin');
  await expectReject(r.auth.changePassword('admin', 'Brand1newpw'), /اسکریپت/, 'admin password cannot be changed from the UI');
  assert.ok(mem.get('shadhosh_v1_app_db_v2')!.includes(ADMIN_VERIFIER));
  const adminReset = await r.auth.requestPasswordRecovery('admin@example.test');
  await expectReject(r.auth.resetPassword('admin@example.test', adminReset.demoCodeHint!, 'Hijack1pass'), /کد تایید/, 'admin cannot be reset by email');
  assert.equal((await r.auth.loginWithCredentials('admin', 'admin')).user.id, '0f2a1001-7b4c-4c32-9a10-000000000001');

  console.log('PASS auth: registration, OTP, login throttle, recovery, password change, roles approval, no secrets in storage');
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
