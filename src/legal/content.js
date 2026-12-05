// Pluger's legal pages, as plain data so they are easy to update and test.
//
// These are careful drafts written around South African law (the Consumer
// Protection Act, the Electronic Communications and Transactions Act and the
// Protection of Personal Information Act). They are not legal advice: have a
// lawyer read them, fill in COMPANY below, then set `reviewed: true`.
//
// When the wording changes in a way people must agree to again, change
// LEGAL_VERSION. Every acceptance is recorded with the version.

export const LEGAL_VERSION = '2026-12-05';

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
export const FEE_NOTICE_DAYS = 30;    // notice before Pluger changes a fee
export const DEBT_DAYS = 7;           // days a seller has to settle a wallet below zero
export const HOLD_DAYS = 90;          // longest Pluger holds money while it looks into fraud
export const BAN_RECORD_YEARS = 5;    // how long a closed-for-breach record is kept

// Sections marked `important: true` limit Pluger's risk or put risk on the user. The
// Consumer Protection Act (section 49) says such terms must be pointed out clearly, so
// the page shows them in a marked box.

/** @returns {{ title: string, intro: string, sections: { heading: string, points: string[], important?: boolean }[] }} */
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
        'If a price or listing is clearly a mistake, Pluger or the seller may cancel the order and refund you in full.',
        'Pluger may hold, cancel or reverse a payment it reasonably believes is fraud, a stolen card or a false claim. Money Pluger holds for an order earns no interest.',
      ] },
      { heading: 'Salons', points: [
        'A salon’s services are supplied by the salon, not by Pluger. You book through Pluger and pay the salon directly.',
        'Pluger is not a party to that service and does not handle that payment. Any problem with a booking or a service (finding the salon, a salon that was closed, the price, the result, a missed booking) is sorted out between you and the salon, outside Pluger. Pluger does not decide these disputes and does not refund services.',
        'Missing 4 bookings at a salon in 90 days blocks you from booking at that salon for as long as that salon has set, up to 90 days from the last one. The salon marks a missed booking; if you think a mark is wrong, ask the salon to undo it.',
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
        'Weapons, drugs, alcohol, tobacco, medicines, gambling, adult or sexual content, and anything illegal in South Africa.',
        'Abuse, threats, hate speech or harassment in designs, crews, routes, reviews or messages.',
        'Trying to get around Pluger’s checks, payments or security, or copying Pluger’s listings, photos or data.',
        'Pluger may hide content, cancel orders and suspend or close accounts that break these rules.',
      ] },
      { heading: 'Respect for faith and belief', points: [
        'Pluger is open to everyone. Nobody is refused, as a buyer or a seller, because of their religion, belief, race, gender or any other ground the Constitution protects.',
        'No product, design, shop name, review or message may promote hatred against a religion or its followers, or mock or insult a religion, its sacred figures, texts, symbols or places of worship.',
        'Pluger may refuse or remove any product, design or content that it reasonably believes is offensive on religious or moral grounds. Pluger decides this for everyone in the same way, whatever the faith concerned.',
        'Religious goods (such as clothing, books and gifts of any faith) are welcome, as long as they follow the other rules.',
      ] },
      { heading: 'What belongs to whom', points: [
        'The Pluger name, logo, design and software belong to Pluger. You may not copy or use them without written permission.',
        'What you post (photos, designs, reviews, routes) stays yours. You give Pluger permission, free of charge, to show it on Pluger and to use it to advertise Pluger, for as long as it is on Pluger. Only post what you have the right to post.',
      ] },
      { heading: 'Important: the limits of Pluger’s responsibility', important: true, points: [
        'Please read this part carefully. It limits what Pluger is responsible for and puts some risks on you.',
        'Pluger is a marketplace. Sellers and salons, not Pluger, supply the products and services, and they are responsible for them: their quality, safety, description and delivery. Pluger checks sellers and products, but a check is not a guarantee.',
        'Pluger helps to sort out problems with orders, as the Returns and refunds policy explains, and refunds what was paid through Pluger when that policy says so.',
        'Pluger tries to keep the app working, but does not promise it will always be available or free of mistakes, and may change or stop a feature.',
        'You use Run safe at your own risk. Runs, crews, routes and meet-ups are arranged by members. Location sharing and SOS depend on your phone, your battery and your network, and may fail. Pluger is not responsible for injury, loss or crime during a run or a meet-up.',
        'As far as the law allows, Pluger is not liable for indirect loss, such as lost income or lost profit, and Pluger’s total liability to you for an order is limited to the amount you paid through Pluger for that order.',
        'If you break these terms or the law, and Pluger suffers a loss or a claim because of it, you must make that loss good.',
        'None of this limits Pluger’s liability for gross negligence, or takes away any right you have under the Consumer Protection Act or the Electronic Communications and Transactions Act.',
      ] },
      { heading: 'Suspending or closing accounts', points: [
        'You can delete your account at any time in Profile.',
        'Pluger may suspend or close an account at once for fraud, abuse or breaking these terms, and otherwise with reasonable notice. Orders already paid are still delivered or refunded.',
      ] },
      { heading: 'Complaints', points: [
        `Contact us first: ${c.email}. We aim to reply within 2 business days.`,
        'If we cannot sort it out, you can go to the Consumer Goods and Services Ombud (CGSO) or the National Consumer Commission.',
      ] },
      { heading: 'Changes and law', points: [
        'We may update these terms. If a change affects you, we tell you in the app and ask you to agree again.',
        'Pluger may send you notices in the app or to your account email. They count as received the next business day.',
        'If a court finds part of these terms invalid, the rest still applies. If Pluger does not act on a breach straight away, it may still act later.',
        'South African law applies, and South African courts decide any dispute.',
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
        'You sell as an independent business. You are not Pluger’s employee, agent or partner, and you may not say that you are.',
      ] },
      { heading: 'What you sell', points: [
        'Only products you made, or have the right to sell. No fakes, copies of big brands, stolen goods, or anything on the not-allowed list in the Terms of use.',
        'Every new product, and every change to a product’s name, description, category, photos or price, is checked before buyers see it.',
        'Your listings must be true: real photos, the right sizes and an honest description.',
        'The “Respect for faith and belief” rules in the Terms of use apply to your shop name, products, photos and messages. Pluger may refuse or remove a listing that breaks them.',
        'You give Pluger permission, free of charge, to show your shop name, logo, photos and listings on Pluger and to use them to advertise Pluger, while your shop is on Pluger.',
        'Pluger decides how shops and products are ordered and shown, and does not promise any number of views, sales or bookings.',
      ] },
      { heading: 'Fees and money', points: [
        'Pluger keeps 14% of the price of the items you sell. Delivery is yours to arrange with each buyer; agree and collect any delivery cost outside Pluger. Payment fees (PayFast, Paystack) are paid by Pluger.',
        'Studio prizes are paid from Pluger’s own commission, never from your share.',
        `Your money for an order is released once the buyer confirms delivery, or ${AUTO_CONFIRM_AFTER_DAYS} days after you send it if the buyer has not reported a problem. If the buyer later reports it never arrived, the money is held again until Pluger decides.`,
        'New sellers: up to 20 products, R5 000 in sales, and a tracked courier or collection by the buyer (no own delivery) until 2 successful orders. Your money is held until then.',
        'You can be paid out from R100, only to a bank account in the name on your ID.',
        'You are responsible for your own income tax and, if you are registered, VAT.',
        `Pluger may change its commission or other fees by telling you in the app at least ${FEE_NOTICE_DAYS} days before. If you keep selling after that date, the new fee applies. You may close your shop instead.`,
        'Money Pluger holds for you earns no interest.',
        'Pluger may take what you owe it off your wallet or your future earnings: refunds, chargebacks from the bank, fees, and fines or costs Pluger has to pay because of your products or conduct.',
        `If your wallet goes below zero, you owe Pluger that amount and must pay it within ${DEBT_DAYS} days of being asked.`,
        `If Pluger reasonably suspects fraud, fakes or false orders, it may hold your money for up to ${HOLD_DAYS} days while it looks into it, and may use it to refund buyers.`,
        'Sales to buyers who found you on Pluger must go through Pluger. If you take such a sale outside Pluger to avoid the fee, Pluger may charge the fee on it and close your shop. Salon services paid at the salon are not covered by this rule.',
      ] },
      { heading: 'Salons', points: [
        'Salons pay a monthly advert fee. You choose your plan, Pluger sets the prices, and your salon shows only while the fee is paid. Pluger takes no cut on your services.',
        'An advert fee covers a calendar month: it runs to the last day of the month it is paid in, whatever day you pay, and is renewed at month end by paying for the next month. It is not refunded once that month has started, including when a salon is suspended for breaking these terms.',
        `If Pluger changes a plan’s price, you keep your old price for ${FEE_NOTICE_DAYS} days.`,
        'You supply your services yourself and are fully responsible for them: your staff’s skill, hygiene, safe products and tools, and any licence or permit the law or your municipality requires.',
        'Keep your hours, services and prices on Pluger correct, honour the bookings clients make, and mark arrivals and no-shows honestly.',
        'A problem with a booking or a service is sorted out between you and your client, outside Pluger. Pluger does not decide these disputes.',
      ] },
      { heading: 'Sending orders', points: [
        `Send every order within ${SHIP_WITHIN_DAYS} business days with a tracked courier, and add the tracking number in Pluger.`,
        'Use the buyer’s name, cell number and address only to deliver that order. Never contact buyers for marketing, and never share their details. Delete them when you no longer need them.',
        'You must look after buyers’ and clients’ information as the Protection of Personal Information Act requires. If it is lost, stolen or seen by someone who should not see it, tell Pluger within 24 hours.',
      ] },
      { heading: 'Problems, returns and refunds', points: [
        'Buyers may report a problem with an order (see the Returns and refunds policy). Your money for that order is held while Pluger looks at it. Answer the buyer’s report in Pluger within 2 business days.',
        'Under the Consumer Protection Act, your products must be safe, of good quality and as described for 6 months. You must repair, replace or refund faulty goods, as the buyer chooses.',
        'If Pluger refunds a buyer, the money comes off your wallet. If you were already paid, it comes off your next earnings.',
        'Pluger’s decision on a reported problem is final on Pluger. It does not take away anyone’s rights under the law.',
      ] },
      { heading: 'Important: your responsibility and Pluger’s limits', important: true, points: [
        'Please read this part carefully. It puts risks on you and limits what Pluger is responsible for.',
        'You are the supplier of your products and services under the Consumer Protection Act. You are responsible for their safety, quality and description, for delivering them, and for obeying every law that applies to your business.',
        'If a buyer, a client, a brand owner, a regulator or anyone else claims against Pluger because of your products, services, listings or conduct, or because you broke these terms or the law, you must cover Pluger’s loss: refunds, damages, fines and reasonable legal costs.',
        'Pluger does not promise that the app will always be available, and is not liable for sales or bookings you lose when it is not, or when a listing is waiting for review, hidden or removed.',
        'As far as the law allows, Pluger is not liable to you for indirect loss or lost profit, and Pluger’s total liability to you in any 12 months is limited to the fees Pluger earned from your shop in the 3 months before the claim.',
        'None of this limits liability for gross negligence, or any right the law says cannot be limited.',
      ] },
      { heading: 'Closing', points: [
        'You can close your shop once all its orders are finished and your wallet is empty.',
        'Pluger may suspend or close a shop at once if it breaks these terms, sells fakes, or gets many complaints, and may close any shop for another reason with 30 days’ notice. Money owed to buyers is refunded first, then money owed to Pluger, and the rest is paid to you.',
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
        'If an item comes back used, damaged or with parts missing, the seller may charge a reasonable amount for that, as the Consumer Protection Act allows.',
        'This does not apply to items made to your own order (custom or personalised), food, or items that cannot be returned for hygiene reasons once opened, such as earrings, underwear and cosmetics.',
      ] },
      { heading: 'Refunds', points: [
        `Refunds go back to the way you paid, within ${REFUND_WITHIN_DAYS} days at the latest. Most take 5 to 10 business days.`,
        'Pluger refunds what was paid through Pluger. A delivery cost you agreed and paid to the seller directly is between you and the seller.',
        'Salon services are paid at the salon, so a refund for a service is asked from the salon. Pluger does not take part in disputes about salon bookings or services.',
        'A refund is not due for damage you caused, for normal wear, or because you used an item in a way it was not made for. Pluger may refuse or reverse a refund based on a false claim, and may close the account.',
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
        'Profile: your South African cell number (asked when you sign up; one number per account, never shown to other people), your name if you add it, and your order email setting.',
        'Security question: the question you chose and your answer. The answer is stored scrambled, never readable. We ask it when you change your cell number, and then email a code to your address to confirm.',
        'Orders: what you bought, the delivery name, cell number and address, and how you paid. Card and bank details are entered on PayFast’s or Paystack’s own pages; we never see them.',
        'Sellers: shop details; ID photo, selfie and product photo (deleted as soon as the shop is approved or declined); the full name on the ID; call notes; bank account (encrypted, only the last 4 digits can be seen).',
        'Studio and Run safe: designs, votes, crews, routes and safety ratings. Who voted or rated is never shown; only totals. When you ask to join a crew, its starter sees your name, any note you add and how many other crews you are in; other runners only see the number of members.',
        'Live location: only while you share a run, only with the buddy link you send. It is deleted when you stop, or after 4 hours at the latest.',
        'Bookings: the salon, service, time, the name you give and any note, and whether you arrived.',
        'Salons: the salon’s street address and its spot on the map. Only clients with a booking there can see them, to get directions.',
        'On your phone only: your bag, your sign-in and Low-data mode. Pluger uses no advertising or tracking cookies.',
        'Pluger does not ask for or record your religion, race, health or political views. Please do not put them in notes or messages.',
      ] },
      { heading: 'Why we use it', points: [
        'To run your account and your orders (needed for our agreement with you).',
        'To check sellers and stop fraud and fakes (our legitimate interest in a safe marketplace).',
        'To keep one account per cell number and stop fake or repeat accounts (our legitimate interest in a safe marketplace).',
        'To keep tax and payment records (the law requires it).',
        'To share your location with your buddy, only when you choose to (your consent, which you can stop at any time).',
        'To email you about your orders. You can turn these emails off in your Profile. We do not send marketing without your consent.',
        'To send notices about your account, security, money owed or changes to these pages. These cannot be turned off while you have an account.',
        'To enforce our terms, collect money owed to Pluger, and bring or defend legal claims (our legitimate interest, and the law).',
        'To count and improve how Pluger is used, with numbers that do not identify you.',
      ] },
      { heading: 'Who sees it', points: [
        'Sellers see the delivery name, cell number and address on orders they must send, and nothing else about you.',
        'Payment: PayFast and Paystack. Hosting and database: Supabase, on servers in the European Union, which has data protection laws at least as strong as POPIA. Order emails: Resend. Each may use your information only to provide their service to Pluger.',
        'Salons see the name and note on bookings made with them.',
        'The police, courts or regulators, when the law requires it, or when Pluger reports fraud or another crime.',
        'Pluger’s lawyers, auditors, insurers and debt collectors, only as far as they need it and under a duty to keep it confidential.',
        'If Pluger is sold or merged, the new owner receives the information and must keep to this policy.',
        'We never sell your information.',
      ] },
      { heading: 'How long we keep it', points: [
        `Orders and payment records: ${RECORDS_YEARS} years, as the Tax Administration Act requires.`,
        'Seller check photos: deleted when the shop is approved or declined.',
        'Live location: deleted when the share ends (4 hours at most).',
        `Accounts and shops closed for fraud, fakes or abuse: the name, the name on the ID, contact details and the reason, for ${BAN_RECORD_YEARS} years, so the same person cannot simply open again.`,
        'Information needed for a dispute or legal claim: until it is finished.',
        'Everything else: until you delete your account.',
      ] },
      { heading: 'Your rights', points: [
        'See your information: email the Information Officer and we send you a copy within 30 days.',
        'Correct it: change your profile any time, or ask us.',
        'Delete it: Profile, “Delete my account”. We remove your personal information and keep only the order records the law requires, without your name, email, cell number or address. If you owe Pluger money, have an open dispute or were closed for a breach, we keep what the section above lists.',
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
