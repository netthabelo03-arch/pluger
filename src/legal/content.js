// Pluger's legal pages, as plain data so they are easy to update and test.
//
// These are careful drafts written around South African law (the Consumer
// Protection Act, the Electronic Communications and Transactions Act and the
// Protection of Personal Information Act). They are not legal advice: have a
// lawyer read them, fill in COMPANY below, then set `reviewed: true`.
//
// When the wording changes in a way people must agree to again, change
// LEGAL_VERSION. Every acceptance is recorded with the version.

export const LEGAL_VERSION = '2026-12-02';

/** Who runs Pluger. ECTA section 43 says these must be shown. Fill in before launch. */
export const COMPANY = {
  // DEMO VALUES for trying the pilot. Every "(demo)" must be replaced with the
  // real details before Pluger opens to the public; Admin, Launch flags them.
  name: 'Pluger (Pty) Ltd (demo)',
  registration: '2026/000000/07 (demo)',
  vat: '', // VAT number, once registered
  address: '1 Demo Street, Orlando West, Soweto, 1804 (demo)',
  email: 'support@pluger.example (demo)',
  phone: '010 000 0000 (demo)',
  informationOfficer: 'Pluger founder (demo)',
  reviewed: false, // true once a lawyer has checked these pages
};

/** Text still waiting to be filled in, so the Launch checklist can flag it. */
export function missingCompanyDetails(company = COMPANY) {
  const labels = { name: 'Company name', registration: 'Registration number', address: 'Address', email: 'Support email', phone: 'Support phone', informationOfficer: 'Information Officer' };
  return Object.entries(labels).filter(([key]) => !company[key] || /\[.*\]|\(demo\)/i.test(company[key])).map(([, label]) => label);
}

const who = (c) => [
  `${c.name}, registration number ${c.registration}${c.vat ? `, VAT number ${c.vat}` : ''}.`,
  `Address: ${c.address}. Email: ${c.email}. Phone: ${c.phone}.`,
];

export const PROBLEM_DAYS = 14;      // report a problem within 14 days of delivery
export const COOLING_OFF_DAYS = 7;   // ECTA s44: change your mind within 7 days of receiving
export const SHIP_WITHIN_DAYS = 3;   // business days for sellers to send an order
export const NOT_ARRIVED_AFTER_DAYS = 5;
export const AUTO_CONFIRM_AFTER_DAYS = 3; // same as AUTO_CONFIRM_DAYS in src/market/orders.js
export const REFUND_WITHIN_DAYS = 30; // ECTA s44(3)
export const RECORDS_YEARS = 5;       // Tax Administration Act

/** @returns {{ title: string, intro: string, sections: { heading: string, points: string[] }[] }} */
export function terms(c = COMPANY) {
  return {
    title: 'Terms of use',
    intro: 'These terms apply when you use Pluger to browse, buy, vote in Studio or use Run safe. Selling has its own Seller terms as well.',
    sections: [
      { heading: 'Who we are', points: [...who(c), 'Pluger is an online marketplace. Independent South African sellers sell their own products to you through Pluger.'] },
      { heading: 'Your account', points: [
        'You must be 18 or older, or have a parent or guardian’s permission, to open an account and buy.',
        'Keep your password to yourself. You are responsible for what happens on your account.',
        'Give true details, especially your name, cell number and delivery address.',
      ] },
      { heading: 'Buying', points: [
        'When you buy, your agreement for the product is with the seller. Pluger collects the payment for the seller, keeps it safe until delivery, and steps in if something goes wrong.',
        'Prices are in rand and include VAT where the seller is registered for VAT. Pluger adds no delivery fee: each seller arranges delivery with you, and any delivery cost is agreed with the seller directly. You see the full total before you pay.',
        'You pay through PayFast or Paystack. Your order is placed once payment is received. Unpaid orders are cancelled after 30 minutes.',
        `Sellers must send orders within ${SHIP_WITHIN_DAYS} business days with a tracked courier. You can follow the tracking number in Orders.`,
        `Tap “I got it” when your order arrives. If you don’t, it counts as delivered ${AUTO_CONFIRM_AFTER_DAYS} days after it was sent, unless you have reported a problem. If it then still hasn’t arrived, you can report it for ${PROBLEM_DAYS} days.`,
        'Returns, refunds and problems with an order are covered in the Returns and refunds policy, which is part of these terms.',
      ] },
      { heading: 'Studio', points: [
        'Only submit designs that are your own work. Designs are checked before members can vote.',
        'Members vote in the last 3 days of each month (72 hours, South African time). The design with the most votes wins (a tie goes to the design submitted first) and may be made into a product. Its designer earns 1.5% of Pluger’s commission on orders delivered that month, paid by Pluger after the month ends.',
      ] },
      { heading: 'Run safe', points: [
        'Run safe helps you run with others and share your location with a buddy you choose. It is not an emergency service and does not alert the police.',
        'In an emergency call 10111 (police), 112 (from a cell phone) or 10177 (ambulance).',
        'Crews and routes are added by members. Pluger does not check them. Run in safe places, at safe times, and trust your own judgement.',
      ] },
      { heading: 'What is not allowed', points: [
        'Fake, stolen or counterfeit goods, or goods you have no right to sell.',
        'Weapons, drugs, alcohol, tobacco, medicines and anything illegal in South Africa.',
        'Abuse, threats, hate speech or harassment in designs, crews, routes or messages.',
        'Trying to get around Pluger’s checks, payments or security.',
        'Pluger may hide content, cancel orders and close accounts that break these rules.',
      ] },
      { heading: 'Responsibility', points: [
        'Pluger checks every seller and every product, but sellers are responsible for their own products.',
        'As far as the law allows, Pluger is not liable for indirect loss. Nothing in these terms takes away your rights under the Consumer Protection Act or the Electronic Communications and Transactions Act.',
      ] },
      { heading: 'Complaints', points: [
        `Contact us first: ${c.email}. We aim to reply within 2 business days.`,
        'If we cannot sort it out, you can go to the Consumer Goods and Services Ombud (CGSO) or the National Consumer Commission.',
      ] },
      { heading: 'Changes and law', points: [
        'We may update these terms. If a change affects you, we tell you in the app and ask you to agree again.',
        'South African law applies.',
        `Version ${LEGAL_VERSION}.`,
      ] },
    ],
  };
}

export function sellerTerms(c = COMPANY) {
  return {
    title: 'Seller terms',
    intro: 'These terms apply to everyone who sells on Pluger, together with the Terms of use and the Returns and refunds policy.',
    sections: [
      { heading: 'Who can sell', points: [
        'You must be 18 or older, have a South African ID, and have a bank account in the same name as your ID.',
        'Before your shop opens, we check your ID, a selfie holding your ID and a photo of your products with a “Pluger” note, and we call you. The photos are deleted as soon as we decide. We keep the name on your ID to check payouts.',
        'Pluger may say no to a shop, or close one, to keep buyers safe.',
      ] },
      { heading: 'What you sell', points: [
        'Only products you made, or have the right to sell. No fakes, copies of big brands, stolen goods, or anything on the not-allowed list in the Terms of use.',
        'Every new product, and every change to a product’s name, description, category, photos or price, is checked before buyers see it.',
        'Your listings must be true: real photos, the right sizes and an honest description.',
      ] },
      { heading: 'Fees and money', points: [
        'Pluger keeps 14% of the price of the items you sell. Delivery is yours to arrange with each buyer; agree and collect any delivery cost outside Pluger. Payment fees (PayFast, Paystack) are paid by Pluger.',
        'Studio prizes are paid from Pluger’s own commission, never from your share.',
        `Your money for an order is released once the buyer confirms delivery, or ${AUTO_CONFIRM_AFTER_DAYS} days after you send it if the buyer has not reported a problem. If the buyer later reports it never arrived, the money is held again until Pluger decides.`,
        'New sellers: up to 20 products, R5 000 in sales, and a tracked courier or collection by the buyer (no own delivery) until 2 successful orders. Your money is held until then.',
        'You can be paid out from R100, only to a bank account in the name on your ID.',
        'You are responsible for your own income tax and, if you are registered, VAT.',
      ] },
      { heading: 'Sending orders', points: [
        `Send every order within ${SHIP_WITHIN_DAYS} business days with a tracked courier, and add the tracking number in Pluger.`,
        'Use the buyer’s name, cell number and address only to deliver that order. Never contact buyers for marketing, and never share their details. Delete them when you no longer need them.',
      ] },
      { heading: 'Problems, returns and refunds', points: [
        'Buyers may report a problem with an order (see the Returns and refunds policy). Your money for that order is held while Pluger looks at it. Answer the buyer’s report in Pluger within 2 business days.',
        'Under the Consumer Protection Act, your products must be safe, of good quality and as described for 6 months. You must repair, replace or refund faulty goods, as the buyer chooses.',
        'If Pluger refunds a buyer, the money comes off your wallet. If you were already paid, it comes off your next earnings.',
        'Pluger’s decision on a reported problem is final on Pluger. It does not take away anyone’s rights under the law.',
      ] },
      { heading: 'Closing', points: [
        'You can close your shop once all its orders are finished and your wallet is empty.',
        'Pluger may suspend or close a shop that breaks these terms, sells fakes, or gets many complaints. Money owed to buyers is refunded first.',
        `Questions: ${c.email}. Version ${LEGAL_VERSION}.`,
      ] },
    ],
  };
}

export function returnsPolicy(c = COMPANY) {
  return {
    title: 'Returns and refunds',
    intro: 'What to do if an order doesn’t arrive, arrives wrong, or you change your mind. Your rights under South African law always apply.',
    sections: [
      { heading: 'How to report a problem', points: [
        'Open Orders, choose the order, and tap “Report a problem” under the shop’s part of it. Say what happened.',
        'The seller is asked to answer, and the seller’s money for that order is held until it is sorted out.',
        'Pluger decides within 5 business days and tells you in the order.',
      ] },
      { heading: 'Not arrived', points: [
        `If the seller has not sent your order ${NOT_ARRIVED_AFTER_DAYS} days after you paid, or it has not arrived ${NOT_ARRIVED_AFTER_DAYS} days after it was sent, report it. If it can’t be found, you get a full refund.`,
      ] },
      { heading: 'Damaged, wrong, missing or not as shown', points: [
        `Report it within ${PROBLEM_DAYS} days of delivery. You send it back at no cost, and choose a replacement, a repair or a full refund.`,
        'The Consumer Protection Act also gives you 6 months on goods that are faulty or unsafe. After 14 days, contact us and we will help you with the seller.',
      ] },
      { heading: 'Changed your mind', points: [
        `You may cancel within ${COOLING_OFF_DAYS} days of receiving your order, without giving a reason (Electronic Communications and Transactions Act, section 44). Report it in Orders as “I changed my mind”.`,
        'Send the item back unused, in its packaging, within 7 days of cancelling. You pay the cost of sending it back.',
        'This does not apply to items made to your own order (custom or personalised), food, or items that cannot be returned for hygiene reasons once opened, such as earrings, underwear and cosmetics.',
      ] },
      { heading: 'Refunds', points: [
        `Refunds go back to the way you paid, within ${REFUND_WITHIN_DAYS} days at the latest. Most take 5 to 10 business days.`,
        `Questions: ${c.email}. Version ${LEGAL_VERSION}.`,
      ] },
    ],
  };
}

export function privacyPolicy(c = COMPANY) {
  return {
    title: 'Privacy policy',
    intro: 'How Pluger looks after your personal information, as the Protection of Personal Information Act (POPIA) requires.',
    sections: [
      { heading: 'Who is responsible', points: [
        ...who(c),
        `Information Officer: ${c.informationOfficer}, ${c.email}.`,
      ] },
      { heading: 'What we keep', points: [
        'Account: your email address and password (stored scrambled, never readable).',
        'Profile: your name and South African cell number, if you add them, and your order email setting.',
        'Orders: what you bought, the delivery name, cell number and address, and how you paid. Card and bank details are entered on PayFast’s or Paystack’s own pages; we never see them.',
        'Sellers: shop details; ID photo, selfie and product photo (deleted as soon as the shop is approved or declined); the full name on the ID; call notes; bank account (encrypted, only the last 4 digits can be seen).',
        'Studio and Run safe: designs, votes, crews, routes and safety ratings. Who voted or rated is never shown; only totals. When you ask to join a crew, its starter sees your name, any note you add and how many other crews you are in; other runners only see the number of members.',
        'Live location: only while you share a run, only with the buddy link you send. It is deleted when you stop, or after 4 hours at the latest.',
        'On your phone only: your bag, your sign-in and Low-data mode. Pluger uses no advertising or tracking cookies.',
      ] },
      { heading: 'Why we use it', points: [
        'To run your account and your orders (needed for our agreement with you).',
        'To check sellers and stop fraud and fakes (our legitimate interest in a safe marketplace).',
        'To keep tax and payment records (the law requires it).',
        'To share your location with your buddy, only when you choose to (your consent, which you can stop at any time).',
        'To email you about your orders. You can turn these emails off in your Profile. We do not send marketing without your consent.',
      ] },
      { heading: 'Who sees it', points: [
        'Sellers see the delivery name, cell number and address on orders they must send, and nothing else about you.',
        'Payment: PayFast and Paystack. Hosting and database: Supabase, on servers in the European Union, which has data protection laws at least as strong as POPIA. Order emails: Resend. Each may use your information only to provide their service to Pluger.',
        'The police or courts, only when the law requires it.',
        'We never sell your information.',
      ] },
      { heading: 'How long we keep it', points: [
        `Orders and payment records: ${RECORDS_YEARS} years, as the Tax Administration Act requires.`,
        'Seller check photos: deleted when the shop is approved or declined.',
        'Live location: deleted when the share ends (4 hours at most).',
        'Everything else: until you delete your account.',
      ] },
      { heading: 'Your rights', points: [
        'See your information: email the Information Officer and we send you a copy within 30 days.',
        'Correct it: change your profile any time, or ask us.',
        'Delete it: Profile, “Delete my account”. We remove your personal information and keep only the order records the law requires, without your name, email, cell number or address.',
        'Object or ask questions: email the Information Officer.',
        'Complain to the Information Regulator: POPIAComplaints@inforegulator.org.za, 010 023 5200, inforegulator.org.za.',
      ] },
      { heading: 'Security', points: [
        'Every table is protected so people can only reach their own information. Bank account numbers are encrypted. Admin actions are limited to Pluger’s admins.',
        'If your information is ever exposed, we will tell you and the Information Regulator as soon as we can.',
      ] },
      { heading: 'Children', points: [
        'Pluger is not meant for children under 18 without a parent or guardian.',
        `Version ${LEGAL_VERSION}.`,
      ] },
    ],
  };
}

export const LEGAL_PAGES = { terms, 'seller-terms': sellerTerms, returns: returnsPolicy, privacy: privacyPolicy };
