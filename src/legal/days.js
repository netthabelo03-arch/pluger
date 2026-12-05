// The numbers in Pluger's rules (days and years). The legal pages quote them, and the
// order and problem rules use them, so they are written once here.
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
