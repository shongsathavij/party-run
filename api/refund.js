// A store cancels after it's been paid (the "rental cancels" curveball): refund the payment.
import { open } from './_lib/permit.js';
import { refund } from './_lib/stripe.js';
import { post, fail } from './_lib/http.js';

export default post(async ({ permission, signature, permits, payment }) => {
  // Only the permission that paid can refund it: every permission she approved this run is
  // checked, and the payment must name one of them (set by buy, in its Stripe metadata).
  const list = Array.isArray(permits) && permits.length ? permits.slice(0, 10) : [{ permission, signature }];
  const ids = list.map((p) => open(p?.permission, p?.signature).id);
  if (typeof payment !== 'string' || !/^pi_[\w-]+$/.test(payment)) throw fail('Missing the payment.');
  const r = await refund({ paymentIntent: payment, permIds: ids });
  return { status: 'refunded', refund: r.id, sample: Boolean(r.sample) };
}, { name: 'refund', perHour: 60 });
