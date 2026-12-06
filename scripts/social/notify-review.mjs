// Sunday email: link to the review page plus a count of what is waiting.
//   node scripts/social/notify-review.mjs [--dry]
// Needs SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, SMTP_USER, SMTP_PASS (Gmail app password).
import nodemailer from 'nodemailer';
import { getServiceClient } from './lib/env.mjs';

const dry = process.argv.includes('--dry');
const redo = process.argv.includes('--redo'); // sent by the redo workflow: the rewritten posts are ready
const REVIEW_URL = process.env.REVIEW_URL || 'https://raphyzone.pages.dev/admin-social';
const to = process.env.NOTIFY_TO || process.env.SMTP_USER;

let subject; let text;
if (redo) {
  // every post of these weeks was reviewed before the redo started, so the drafts are the rewritten ones
  const weeks = JSON.parse(process.env.WEEKS || '[]');
  const { data: drafts, error: dErr } = await getServiceClient().from('social_posts')
    .select('hook, kind, render_status, render_error, scheduled_date').in('week_start', weeks).eq('status', 'draft').order('scheduled_date');
  if (dErr) throw dErr;
  const rendered = drafts.filter((p) => p.render_status === 'rendered');
  const stuck = drafts.filter((p) => p.render_status !== 'rendered');
  subject = stuck.length ? `Redo finished: ${rendered.length} ready, ${stuck.length} not rendered` : `Redo finished: ${rendered.length} post${rendered.length === 1 ? '' : 's'} ready to review`;
  text = [
    REVIEW_URL, '',
    ...rendered.map((p) => `Ready: ${p.scheduled_date} ${p.hook}`),
    ...stuck.map((p) => `NOT rendered: ${p.scheduled_date} ${p.hook}${p.render_error ? ` (${p.render_error})` : ''}`),
    ...(stuck.length ? ['', 'Check the Instagram renderer workflow.'] : []),
  ].join('\n');
} else {
const { data: posts, error } = await getServiceClient().from('social_posts')
  .select('status, render_status, scheduled_date').in('status', ['draft', 'redo', 'approved']);
if (error) throw error;

const ready = posts.filter((p) => p.status === 'draft' && p.render_status === 'rendered').length;
const unrendered = posts.filter((p) => p.status === 'draft' && p.render_status !== 'rendered').length;
const approved = posts.filter((p) => p.status === 'approved').length;

subject = ready ? `${ready} Instagram posts ready to review` : 'Instagram review: nothing ready yet';
text = [
  REVIEW_URL, '',
  `Ready to review: ${ready}`,
  `Drafts not rendered yet: ${unrendered}${unrendered ? ' (check the Instagram renderer workflow)' : ''}`,
  `Already approved, waiting to publish: ${approved}`,
].join('\n');
}

console.log(`${subject}\n${text}`);
if (dry) process.exit(0);

const transport = nodemailer.createTransport({
  host: 'smtp.gmail.com', port: 465, secure: true,
  auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
});
await transport.sendMail({ from: process.env.SMTP_USER, to, subject, text });
console.log(`Sent to ${to}`);
