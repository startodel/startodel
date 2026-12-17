// The pilot flag cannot enable or replace a normal production radio mode.
export function learningRadioMode(value: unknown, development: boolean) {
  const localPilot = development && value === "scored-local";
  const scored = value === "scored" || localPilot;
  return { localPilot, scored, flag: value === "true" || value === true || scored };
}
