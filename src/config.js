// App-wide constants and the build-time configuration.

// Values injected by build.mjs as window.JUNCTION_CONFIG (empty for the Claude artifact build).
export const CFG = (typeof window !== 'undefined' && window.JUNCTION_CONFIG) || {};

export const REACH = 3.0; // metres: you have to walk up to the wall to draw on it
export const AUTO_HIDE = 3; // reports before a mark is hidden for everyone (mirrors app_config.auto_hide_reports)
export const COLORS = [
  '#ffffff',
  '#111111',
  '#e23b2e',
  '#f2c230',
  '#1f8fd8',
  '#00a6a0',
  '#3db34a',
  '#e46aa8',
  '#7a4bd0',
];
