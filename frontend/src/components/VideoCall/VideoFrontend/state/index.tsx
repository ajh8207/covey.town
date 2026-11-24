// AI assistance: cut down with Claude Code, prompted by Kush, when video moved from Twilio to
// Agora. Twilio's token, recording and room settings are gone; only the shown error is left.
import React, { createContext, useContext, useState } from 'react';

export interface StateContextType {
  error: Error | null;
  setError(error: Error | null): void;
}

export const StateContext = createContext<StateContextType>(null!);

export default function AppStateProvider(props: React.PropsWithChildren<{}>) {
  const [error, setError] = useState<Error | null>(null);
  return (
    <StateContext.Provider value={{ error, setError }}>{props.children}</StateContext.Provider>
  );
}

export function useAppState() {
  const context = useContext(StateContext);
  if (!context) {
    throw new Error('useAppState must be used within the AppStateProvider');
  }
  return context;
}
