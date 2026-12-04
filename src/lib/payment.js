// PDFs need a standard web URL: viewers can discard custom upi:// actions.
// Keep this public address stable so shared PDFs also work outside this browser.
export const PAYMENT_PAGE_URL = "https://adplix-receipt.vercel.app/?pay=1";
export const UPI_PAYMENT_URL =
  "upi://pay?pa=azhiq2004-2@oksbi&pn=Mohamed%20Ashiq%20A&aid=uGICAgMC4wcv_AQ";

const recipient = new URL(UPI_PAYMENT_URL).searchParams;
export const UPI_ID = recipient.get("pa");
export const UPI_NAME = recipient.get("pn");
