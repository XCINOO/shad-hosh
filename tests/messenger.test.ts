// Run: npx tsx --tsconfig tsconfig.app.json tests/messenger.test.ts
import assert from 'node:assert/strict';
import { expectReject, loadRepos, registerVia } from './_helpers';

async function main() {
  const r = await loadRepos();
  const { hasPermission, getCreatableCategories, canAccessAdminSection } = await import('../src/permissions/permissionChecker');
  const SCHOOL = 'school-garous-01';

  const login = async (u: string, p = 'Passw0rd!x') => (await r.auth.loginWithCredentials(u, p)).user;
  const approve = async (username: string) => {
    await r.auth.loginWithCredentials('admin', 'admin');
    const req = (await r.admin.listPendingRoleRequests(SCHOOL)).find((q) => q.username === username && q.status === 'pending');
    assert.ok(req, `${username} must have a pending request`);
    await r.admin.resolveRoleRequest(req.id, 'approved');
    r.auth.logout();
  };

  // ---- create one account per role through the real registration flow ----
  const student1 = await registerVia(r, 'student', 'stu_one'); r.auth.logout();
  const student2 = await registerVia(r, 'student', 'stu_two'); r.auth.logout();
  const teacher = await registerVia(r, 'teacher', 'tea_one'); r.auth.logout();
  const affairs = await registerVia(r, 'student_affairs_deputy', 'aff_one'); r.auth.logout();
  const academic = await registerVia(r, 'education_deputy', 'acd_one'); r.auth.logout();
  const principal2 = await registerVia(r, 'principal', 'prin_two'); r.auth.logout();
  const pendingTeacher = await registerVia(r, 'teacher', 'tea_pending'); r.auth.logout();
  for (const u of ['tea_one', 'aff_one', 'acd_one', 'prin_two']) await approve(u);

  // ================== FIVE ROLES: permission matrix ==================
  const asUser = async (name: string) => login(name === 'admin' ? 'admin' : name, name === 'admin' ? 'admin' : 'Passw0rd!x');
  const principal = await asUser('admin');
  const t = await asUser('tea_one');
  const aff = await asUser('aff_one');
  const acd = await asUser('acd_one');
  const stu = await asUser('stu_one');
  const pend = await asUser('tea_pending');
  const prin2 = await asUser('prin_two');
  assert.equal(pend.roleStatus, 'pending');
  assert.equal(prin2.roleStatus, 'approved');

  // admin dashboard access
  assert.deepEqual([principal, prin2, acd, aff, t, stu, pend].map(canAccessAdminSection), [true, true, true, true, false, false, false]);
  // only principals approve roles / see audit
  for (const [u, want] of [[principal, true], [prin2, true], [acd, false], [aff, false], [t, false], [stu, false]] as const) {
    assert.equal(hasPermission(u, 'approve_pending_roles'), want, `approve_pending_roles ${u.username}`);
    assert.equal(hasPermission(u, 'view_audit_logs'), want, `view_audit_logs ${u.username}`);
  }
  // what each role may create
  assert.deepEqual(getCreatableCategories(principal, 'group'), ['class', 'subject', 'teachers', 'community']);
  assert.equal(getCreatableCategories(principal, 'channel').length, 5);
  assert.deepEqual(getCreatableCategories(acd, 'group'), ['class', 'subject']);
  assert.deepEqual(getCreatableCategories(acd, 'channel'), ['academic_announcements', 'exam_schedules']);
  assert.deepEqual(getCreatableCategories(aff, 'group'), ['community']);
  assert.deepEqual(getCreatableCategories(aff, 'channel'), ['student_affairs', 'school_news']);
  assert.deepEqual(getCreatableCategories(t, 'group'), ['class', 'subject']);
  assert.deepEqual(getCreatableCategories(t, 'channel'), []);
  assert.deepEqual(getCreatableCategories(stu, 'group'), []);
  assert.deepEqual(getCreatableCategories(pend, 'group'), [], 'pending role has no teacher powers');
  // channel posting scope
  const examCtx = { conversationType: 'channel', channelCategory: 'exam_schedules' } as const;
  assert.equal(hasPermission(acd, 'send_message', examCtx), true);
  assert.equal(hasPermission(aff, 'send_message', examCtx), false, 'affairs deputy cannot post exam schedules');
  assert.equal(hasPermission(t, 'send_message', examCtx), false);
  assert.equal(hasPermission(stu, 'send_message', examCtx), false);
  assert.equal(hasPermission(aff, 'send_message', { conversationType: 'channel', channelCategory: 'student_affairs' }), true);

  // ================== channels ==================
  await login('admin', 'admin');
  const now = new Date().toISOString();
  const member = (u: typeof principal) => ({ userId: u.id, displayName: u.displayName, username: u.username, role: u.role, avatarColor: u.avatarColor, isAdmin: true, isMuted: false, joinedAt: now });
  const baseConv = { schoolId: SCHOOL, description: '', avatarColor: '#111', isMutedByMe: false, unreadCount: 0, lastMessagePreview: '', lastMessageAt: now, assignedManagerIds: [principal.id] };
  const channel = await r.messaging.createConversation({
    ...baseConv, id: 'ch-1', type: 'channel', title: 'اطلاعیه‌ها', channelCategory: 'school_announcements', members: [member(principal)],
  });
  assert.equal(channel.members.length, (await r.users.listSchoolUsers(SCHOOL)).length, 'channel reaches every school account');
  const mkMsg = (conversationId: string, id: string, u: typeof principal, text: string, extra = {}) => ({
    id, conversationId, senderId: u.id, senderName: 'client-supplied', senderRole: 'principal' as const, text, createdAt: new Date().toISOString(), status: 'mock_sent' as const, ...extra,
  });
  const post = await r.messaging.saveMessage(mkMsg('ch-1', 'm-1', principal, 'امتحان فردا'));
  assert.equal(post.senderName, principal.displayName, 'sender name comes from the account, not the client');
  r.auth.logout();

  await login('stu_one');
  const sConvs = await r.messaging.listConversations(SCHOOL, stu.id);
  assert.equal(sConvs.find((c) => c.id === 'ch-1')?.unreadCount, 1, 'student sees the channel with 1 unread');
  assert.ok((await r.messaging.listNotifications(stu.id)).some((n) => n.kind === 'announcement'), 'announcement notification');
  await expectReject(r.messaging.saveMessage(mkMsg('ch-1', 'm-x', stu, 'hi')), /اجازه/, 'student cannot publish to a channel');
  await expectReject(r.messaging.createConversation({ ...baseConv, id: 'ch-2', type: 'channel', title: 'x', channelCategory: 'school_news', members: [member(stu)] }), /اجازه/, 'student cannot create channels');
  await r.messaging.markRead('ch-1');
  assert.equal((await r.messaging.listConversations(SCHOOL, stu.id)).find((c) => c.id === 'ch-1')?.unreadCount, 0);
  await r.messaging.markAllNotificationsRead();
  assert.ok((await r.messaging.listNotifications(stu.id)).every((n) => n.isRead));
  r.auth.logout();

  // ================== groups: teacher manages, polls, pin, reply, edit, delete ==================
  await login('tea_one');
  const group = await r.messaging.createConversation({
    ...baseConv, id: 'g-1', type: 'group', title: 'ریاضی ۱۰', groupCategory: 'subject', groupStatus: 'active', assignedManagerIds: [t.id],
    members: [member(t), { ...member(stu), isAdmin: false }, { ...member({ ...stu, id: student2.user.id, username: 'stu_two', displayName: 'stu_two' }), isAdmin: false }],
  });
  assert.equal(group.members.length, 3);
  await r.messaging.saveMessage(mkMsg('g-1', 'g-m1', t, 'سلام بچه‌ها'));
  const poll = await r.messaging.saveMessage(mkMsg('g-1', 'g-poll', t, 'نظرسنجی', {
    poll: { id: 'p1', question: 'روز جلسه؟', allowMultiple: false, isClosed: false, options: [{ id: 'o1', text: 'شنبه', voterIds: [] }, { id: 'o2', text: 'یکشنبه', voterIds: [] }] },
  }));
  assert.equal(poll.poll?.options.length, 2);
  await expectReject(r.messaging.saveMessage(mkMsg('g-1', 'g-empty', t, '   ')), /خالی/, 'empty message rejected');
  await expectReject(r.messaging.saveMessage(mkMsg('g-1', 'g-big', t, 'x'.repeat(4001))), /طولانی/, 'oversized message rejected');
  await expectReject(r.messaging.saveMessage(mkMsg('g-1', 'g-att', t, 'file', { attachments: [{ id: 'a', kind: 'file', name: 'big.zip', sizeBytes: 26 * 1024 * 1024, mimeType: 'application/zip' }] })), /حجم/, 'oversized attachment rejected');
  await expectReject(r.messaging.saveMessage(mkMsg('g-1', 'g-bad-reply', t, 'x', { replyTo: { messageId: 'ghost', senderName: 'n', snippet: 's' } })), /پاسخ/, 'reply to a missing message rejected');
  await r.messaging.updateConversation('g-1', { pinnedMessageId: 'g-m1' });
  const page1 = await r.messaging.getMessagesPage('g-1', 25);
  assert.equal(page1.items.find((m) => m.id === 'g-m1')?.isPinned, true, 'pin survives reload');
  assert.equal(page1.items.find((m) => m.id === 'g-poll')?.isPinned, false);
  r.auth.logout();

  // student: replies, votes, cannot pin / poll / edit others
  await login('stu_one');
  const reply = await r.messaging.saveMessage(mkMsg('g-1', 'g-r1', stu, 'سلام استاد', { replyTo: { messageId: 'g-m1', senderName: 'x', snippet: 'سلام بچه‌ها' } }));
  assert.equal(reply.replyTo?.messageId, 'g-m1');
  assert.equal(reply.senderRole, 'student');
  let voted = await r.messaging.votePoll('g-1', 'g-poll', 'o1');
  assert.deepEqual(voted.poll?.options.map((o) => o.voterIds.length), [1, 0]);
  voted = await r.messaging.votePoll('g-1', 'g-poll', 'o2');
  assert.deepEqual(voted.poll?.options.map((o) => o.voterIds.length), [0, 1], 'single choice moves the vote');
  voted = await r.messaging.votePoll('g-1', 'g-poll', 'o2');
  assert.deepEqual(voted.poll?.options.map((o) => o.voterIds.length), [0, 0], 'voting again retracts');
  await expectReject(r.messaging.saveMessage(mkMsg('g-1', 'g-poll2', stu, 'نظرسنجی', { poll: { id: 'p', question: 'q', allowMultiple: false, isClosed: false, options: [] } })), /اجازه/, 'student cannot create polls');
  await expectReject(r.messaging.updateConversation('g-1', { pinnedMessageId: 'g-r1' }), /اجازه/, 'student cannot pin in a group');
  await expectReject(r.messaging.updateMessage('g-1', 'g-m1', 'hacked'), /اجازه/, 'cannot edit someone else');
  await expectReject(r.messaging.deleteMessage('g-1', 'g-m1'), /اجازه/, 'cannot delete someone else');
  await expectReject(r.messaging.updateMessage('g-1', 'g-r1', '  '), /خالی/, 'edit cannot blank a message');
  const edited = await r.messaging.updateMessage('g-1', 'g-r1', 'سلام استاد، ممنون');
  assert.ok(edited.editedAt && edited.text === 'سلام استاد، ممنون');
  assert.equal((await r.messaging.listConversations(SCHOOL, stu.id)).find((c) => c.id === 'g-1')?.lastMessagePreview, 'سلام استاد، ممنون', 'preview follows an edit of the last message');

  // outsider cannot read
  r.auth.logout();
  await login('acd_one');
  await expectReject(r.messaging.getMessagesPage('g-1', 25), /اجازه/, 'non-member cannot read a group');
  r.auth.logout();

  // search: only inside own conversations; Persian text; min length
  await login('stu_one');
  assert.equal((await r.messaging.searchMessages('امتحان')).length, 1, 'finds the channel post');
  assert.equal((await r.messaging.searchMessages('ا')).length, 0, 'too-short query');
  assert.ok((await r.messaging.searchMessages('سلام')).length >= 2);
  r.auth.logout();
  await login('acd_one');
  assert.equal((await r.messaging.searchMessages('بچه‌ها')).length, 0, 'search never leaks other groups');
  r.auth.logout();

  // teacher deletes a pinned message -> pin cleared, preview recomputed; moderator may delete a student's post
  await login('tea_one');
  await r.messaging.deleteMessage('g-1', 'g-r1'); // moderator delete of a student's message
  await r.messaging.deleteMessage('g-1', 'g-m1');
  const afterDelete = (await r.messaging.listConversations(SCHOOL, t.id)).find((c) => c.id === 'g-1')!;
  assert.equal(afterDelete.pinnedMessageId, undefined, 'deleting the pinned message clears the pin');
  assert.equal(afterDelete.lastMessagePreview, 'نظرسنجی', 'preview recomputed from the remaining last message');
  r.auth.logout();

  // pending teacher: never labelled as a teacher in a thread, never a manager
  await login('tea_pending');
  await expectReject(r.messaging.createConversation({ ...baseConv, id: 'g-p', type: 'group', title: 'x', groupCategory: 'class', members: [member(pend)] }), /اجازه/, 'pending teacher cannot create groups');
  r.auth.logout();

  // ================== direct messages ==================
  const dm = (me: typeof principal, peer: { id: string; username: string; displayName: string; role: typeof principal.role; avatarColor: string }, id: string) => ({
    ...baseConv, id, type: 'direct' as const, title: peer.displayName, members: [
      { userId: peer.id, displayName: peer.displayName, username: peer.username, role: peer.role, avatarColor: peer.avatarColor, isAdmin: false, isMuted: false, joinedAt: now },
      { ...member(me), isAdmin: false },
    ],
  });
  await login('stu_one');
  const peer2 = (await r.users.getUserById(student2.user.id))!;
  const d1 = await r.messaging.createConversation(dm(stu, peer2, 'dm-1'));
  const d1again = await r.messaging.createConversation(dm(stu, peer2, 'dm-1-dup'));
  assert.equal(d1again.id, d1.id, 'a second DM request returns the existing chat');
  const pinMsg = await r.messaging.saveMessage(mkMsg(d1.id, 'dm-m1', stu, 'hello'));
  await r.messaging.updateConversation(d1.id, { pinnedMessageId: pinMsg.id });
  r.auth.logout();
  await login('stu_two');
  assert.equal((await r.messaging.listConversations(SCHOOL, peer2.id)).find((c) => c.id === d1.id)?.unreadCount, 1, 'peer receives the DM');
  // read receipts: "sent" until the peer reads, then "read" for the sender — derived from stored read positions
  assert.equal((await r.messaging.getMessagesPage(d1.id, 20)).items.find((m) => m.id === 'dm-m1')?.status, 'sent', 'unread by the peer yet');
  await r.messaging.markRead(d1.id);
  r.auth.logout();
  await login('stu_one');
  const tick = (await r.messaging.getMessagesPage(d1.id, 20)).items.find((m) => m.id === 'dm-m1');
  assert.equal(tick?.status, 'read', 'sender sees the read tick after the peer opened the chat');
  assert.deepEqual(tick?.readBy, [student2.user.id]);
  r.auth.logout();
  await login('stu_two');
  await r.messaging.updateConversation(d1.id, { pinnedMessageId: undefined }); // either participant may pin/unpin in a DM
  await expectReject(r.messaging.deleteMessage(d1.id, 'dm-m1'), /اجازه/, 'cannot delete the other participant’s DM message');
  // privacy: staff_only
  await r.users.updateProfile(peer2.id, { privacy: { ...peer2.privacy, allowDirectMessagesFrom: 'staff_only' } });
  r.auth.logout();
  await login('prin_two', 'Passw0rd!x');
  await r.auth.loginWithCredentials('stu_one', 'Passw0rd!x');
  const staffOnlyPeer = (await r.users.getUserById(student2.user.id))!;
  // existing chat is still allowed (it already exists); a *new* student -> staff_only student chat is refused
  const stu3 = await registerVia(r, 'student', 'stu_three'); r.auth.logout();
  await login('stu_three');
  await expectReject(r.messaging.createConversation(dm(stu3.user, staffOnlyPeer, 'dm-2')), /دبیران|مدیریت/, 'staff_only blocks students');
  // pending teacher counts as a student, approved teacher is staff
  r.auth.logout();
  await login('tea_pending');
  await expectReject(r.messaging.createConversation(dm(pend, staffOnlyPeer, 'dm-3')), /دبیران|مدیریت/, 'pending teacher is not staff');
  r.auth.logout();
  await login('tea_one');
  const dm4 = await r.messaging.createConversation(dm(t, staffOnlyPeer, 'dm-4'));
  assert.ok(dm4.id);
  // contacts_and_staff: a student with no shared chat is refused
  r.auth.logout();
  await login('stu_two');
  await r.users.updateProfile(peer2.id, { privacy: { ...peer2.privacy, allowDirectMessagesFrom: 'contacts_and_staff' } });
  r.auth.logout();
  await login('stu_three');
  await expectReject(r.messaging.createConversation(dm(stu3.user, staffOnlyPeer, 'dm-5')), /مخاطبین/, 'contacts_and_staff blocks strangers');
  // school-wide switch: student DMs disabled
  r.auth.logout();
  await login('admin', 'admin');
  const settings = await r.admin.getSchoolSettings(SCHOOL);
  await r.admin.updateSchoolSettings({ ...settings, allowStudentDirectMessages: false });
  r.auth.logout();
  await login('stu_one');
  const peer3 = (await r.users.getUserById(stu3.user.id))!;
  await expectReject(r.messaging.createConversation(dm(stu, peer3, 'dm-6')), /غیرفعال/, 'student->student DM disabled by the school');
  const teacherProfile = (await r.users.getUserById(teacher.user.id))!;
  assert.ok((await r.messaging.createConversation(dm(stu, teacherProfile, 'dm-7'))).id, 'student -> teacher still allowed');
  r.auth.logout();
  void principal2; void academic; void affairs; void pendingTeacher; void student1;

  console.log('PASS messenger: 5-role permission matrix, channels, groups, polls, replies, edit/delete, pin, search, DM privacy');
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
