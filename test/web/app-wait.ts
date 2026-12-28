// For a vi.waitFor that covers a render of <App />: its 1000 ms default is too short on a loaded runner.
// Stays under the 5000 ms a test gets, so a failed wait still reports its own assertion.
export const APP_WAIT = { timeout: 4000 };
