// Feature switches. Default OFF for anything not backed by a working
// backend endpoint (no dead UI). A switch may only be turned on when the
// backing endpoint exists and has been verified end to end.
export const FEATURES = {
  publicCalculator: true, // pure frontend maths, tested against backend preview
  loanProductsPublic: false, // needs a public-safe products read path
  chargesPage: false, // needs charge data/settings surface
  eligibilityCheck: false, // BLOCKED-BUSINESS: no eligibility rules supplied
  applyOnline: false, // BLOCKED-BACKEND: no application intake endpoint
  otpLogin: false, // BLOCKED-BACKEND: no OTP endpoints/provider (D5)
  forgotPassword: false, // BLOCKED-BACKEND: no reset endpoint
  onlinePayments: false, // BLOCKED-BACKEND: no gateway integration (D5)
  documentUpload: false, // BLOCKED-BACKEND: no upload endpoints
  supportTickets: false, // BLOCKED-BACKEND: no ticket system
};
