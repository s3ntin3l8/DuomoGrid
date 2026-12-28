// For a vi.waitFor that covers a render of <App />: its 1000 ms default is too short on a loaded runner.
// Under a test's 5000 ms, but a test with several such waits can still hit that limit first.
export const APP_WAIT = { timeout: 4000 };
