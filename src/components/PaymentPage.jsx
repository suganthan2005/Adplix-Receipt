import { useEffect, useState } from "react";
import QRCode from "qrcode";
import { UPI_NAME, UPI_PAYMENT_URL } from "../lib/payment.js";
import "./PaymentPage.css";

export default function PaymentPage() {
  const [qr, setQr] = useState("");
  const [qrError, setQrError] = useState(false);

  useEffect(() => {
    document.title = "Pay Adplix Media";
    let active = true;
    QRCode.toDataURL(UPI_PAYMENT_URL, { width: 240, margin: 4 })
      .then((url) => {
        if (active) setQr(url);
      })
      .catch(() => {
        if (active) setQrError(true);
      });
    return () => {
      active = false;
    };
  }, []);

  return (
    <main className="payment-shell">
      <section className="payment-card" aria-labelledby="payment-title">
        <img
          className="payment-logo"
          src="/assets/adplix-logo.png"
          alt="Adplix Media"
        />
        <h1 id="payment-title">Pay Adplix Media</h1>
        <p>Enter the balance due from your invoice in your UPI app.</p>
        <a className="button-primary payment-open" href={UPI_PAYMENT_URL}>
          Open UPI app
        </a>
        <p className="payment-help">
          On a computer? Scan this code with your UPI app.
        </p>
        <div className="payment-qr">
          {qr ? (
            <img
              src={qr}
              width="240"
              height="240"
              alt="Scan to pay Adplix Media with UPI"
            />
          ) : (
            <p role="status">
              {qrError
                ? "QR code unavailable. Reload this page or use Open UPI app."
                : "Loading QR code…"}
            </p>
          )}
        </div>
        <p className="payment-recipient">
          Recipient: <strong>{UPI_NAME}</strong>
        </p>
        <p className="payment-help">
          If the app doesn’t open, scan the QR code with your UPI app. Check the
          recipient before confirming.
        </p>
      </section>
    </main>
  );
}
