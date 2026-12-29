import React from 'react';
import { AIAssistantProvider } from './providers/AIAssistantProvider';
import { AuthProvider } from './providers/AuthProvider';
import { EducationProvider } from './providers/EducationProvider';
import { MessagingProvider } from './providers/MessagingProvider';
import { ThemeProvider } from './providers/ThemeProvider';
import { ToastProvider } from './providers/ToastProvider';
import { AppRouter } from './router/AppRouter';

export const App: React.FC = () => {
  return (
    <ThemeProvider>
      <ToastProvider>
        <AuthProvider>
          <MessagingProvider>
            <EducationProvider>
              <AIAssistantProvider>
                <AppRouter />
              </AIAssistantProvider>
            </EducationProvider>
          </MessagingProvider>
        </AuthProvider>
      </ToastProvider>
    </ThemeProvider>
  );
};
