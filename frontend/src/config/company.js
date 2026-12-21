// Single source of truth for company facts shown on public/login surfaces.
// Unknown values stay literal [[TODO: <field>]] until the business supplies
// the originals (D3). NEVER invent legal names, registrations, or contacts.
// scripts/check-placeholders.mjs fails production builds while any remain.
export const COMPANY = {
  legalName: '[[TODO: legalName]]',
  registration: '[[TODO: registration]]',
  address: '[[TODO: address]]',
  phone: '[[TODO: phone]]',
  whatsapp: '[[TODO: whatsapp]]',
  email: '[[TODO: email]]',
  hours: '[[TODO: hours]]',
  grievanceOfficer: '[[TODO: grievanceOfficer]]',
  serviceArea: '[[TODO: serviceArea]]',
  supportResponseTime: '[[TODO: supportResponseTime]]',
};

export function companyValue(field) {
  const value = COMPANY[field];
  return typeof value === 'string' && value.startsWith('[[TODO') ? null : value;
}
