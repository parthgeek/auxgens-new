// Seasonal (Christmas / New Year) site decorations.
// Set FESTIVE_MODE to false to switch off the snowfall, the snow caps on
// cards, the Santa cap on the nav logo and the Christmas video pop-up.
export const FESTIVE_MODE = true;

// Video shown in the Christmas wish pop-up (served from /public).
export const CHRISTMAS_VIDEO_SRC = "/videos/christmas.mp4";

// The pop-up is shown once per browser session; bump this key to show it
// again to visitors who already closed it this session.
export const CHRISTMAS_WISH_STORAGE_KEY = "auxgens-christmas-wish-2026";

// Elements that collect snow on their top edge. Any element can also opt in
// with a `data-snow-cap` attribute, or opt out with `data-snow-cap="off"`.
export const SNOW_CAP_SELECTORS = [
  "[data-snow-cap]",
  // Home
  ".hero-copy-panel",
  ".cia-box",
  ".pillar-item",
  ".service-box",
  ".certs-box",
  ".trust-banner",
  // About
  ".about-value-card",
  ".about-cert-item",
  // Products
  ".prod-card",
  ".prod-cap-card",
  ".prod-problem-card",
  ".prod-related-card",
  // Services
  ".svc-offering-group",
  ".svc-insight-card",
  // Contact / tools
  ".cx-form",
  ".questionnaire-card",
  ".questionnaire-framework-card",
  ".questionnaire-rec-card",
].join(",");
