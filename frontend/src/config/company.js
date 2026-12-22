// Single source of truth for company facts shown on public/login surfaces.
// Values verified from https://www.atriowings.in/ (supplied by the business).
// Unverified fields stay empty ("") so surfaces omit them entirely — NEVER
// invent legal names, registrations, contacts, hours, or social links.
export const COMPANY = {
  legalName: 'Atriowings Technologies',
  registration: '',
  address: 'No. 1, Gurudev Complex, 57th St, Venkatraman Nagar, Korattur, Chennai, Tamil Nadu 600080',
  phone: '+91 88259 48859',
  phoneHref: 'tel:+918825948859',
  whatsapp: '',
  email: 'info@atriowings.in',
  website: 'https://www.atriowings.in/',
  hours: '',
  grievanceOfficer: '',
  serviceArea: 'Global',
  experience: '6+ Years',
  headquarters: 'Chennai, India',
  delivery: 'Global',
  supportResponseTime: '',
};

export function companyValue(field) {
  const value = COMPANY[field];
  return typeof value === 'string' && value.startsWith('[[TODO') ? null : value;
}
