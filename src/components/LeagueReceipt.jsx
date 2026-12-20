import React from 'react';
import { ExternalLink, Printer, ReceiptText } from 'lucide-react';
import { Button } from './ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from './ui/dialog';
import './league-receipt.css';

const dateFormat = new Intl.DateTimeFormat('en-US', {
  timeZone: 'America/Chicago', month: 'short', day: 'numeric', year: 'numeric',
  hour: 'numeric', minute: '2-digit', timeZoneName: 'short',
});
const usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });
const brands = { visa: 'Visa', mastercard: 'Mastercard', amex: 'Amex', discover: 'Discover' };

function Fairway() {
  return <svg viewBox="0 0 200 106" aria-hidden="true" className="absolute bottom-0 right-0 w-[35%] max-w-44">
    <path d="M0 106Q62 64 95 65T200 35V106" fill="#426644"/>
    <path d="M31 106Q81 58 200 78V106" fill="#628460"/>
    <ellipse cx="119" cy="86" rx="55" ry="9" fill="#9cba7a"/>
    <ellipse cx="119" cy="86" rx="7" ry="2.3" fill="#1e3320"/>
    <path d="M119 86V13" stroke="#fcf8e8" strokeWidth="2.5"/>
    <path d="M120 13 159 25 120 37Z" fill="#f7d673"/>
  </svg>;
}

export default function LeagueReceipt({ details, player, membership, test, stripeReceipt }) {
  return <div className="grid gap-1">
    {details && <Dialog>
      <DialogTrigger asChild>
        <Button className="w-full min-h-12 text-base"><ReceiptText />View league receipt</Button>
      </DialogTrigger>
      <DialogContent className="league-receipt gap-0 overflow-x-hidden border-0 bg-[#eff5eb] p-0 text-forest-950 sm:rounded-2xl">
        <header className="relative overflow-hidden bg-forest-900 px-5 pb-6 pt-6 text-white sm:px-7">
          <p className="pr-8 text-xs font-bold uppercase tracking-widest text-[#f7dc8d]">The Lakes · Monday Night</p>
          <DialogTitle className="relative z-10 mt-5 font-serif text-2xl font-normal leading-tight">
            Receipt from <span className="block text-[1.33em] font-bold">Justin Shook</span>
          </DialogTitle>
          <Fairway />
        </header>
        <div className="space-y-4 px-4 py-5 sm:px-6 sm:py-6">
          <DialogDescription className="text-center text-base font-semibold text-forest-950">
            {test ? 'Test payment · No money charged' : 'Payment received'}
          </DialogDescription>
          <div className="rounded-xl border border-[#ccdcca] bg-white px-4 sm:px-5">
            <div className="space-y-1 border-b border-dashed border-[#ccdcca] py-4">
              <h3 className="font-bold">2027 Lakes League registration</h3>
              <p className="text-forest-800">{membership} · {player}</p>
            </div>
            <dl className="py-3 text-sm sm:text-base">
              {details.number && <div><dt>Receipt</dt><dd>#{details.number}</dd></div>}
              <div><dt>Date paid</dt><dd><time dateTime={details.paidAt}>{dateFormat.format(new Date(details.paidAt))}</time></dd></div>
              {details.card && <div><dt>Payment</dt><dd>{brands[details.card.brand] || 'Card'} •••• {details.card.last4}</dd></div>}
              <div className="mt-3 border-t border-[#ccdcca] pt-4 text-lg font-bold"><dt>{test ? 'Test amount' : 'Amount paid'}</dt><dd className="text-2xl">{usd.format(details.amount / 100)}</dd></div>
            </dl>
          </div>
          <p className="text-center text-sm text-forest-800">Processed by Stripe for Get Shook LLC</p>
          <Button className="w-full text-base print:hidden" onClick={() => window.print()}><Printer />Print or save as PDF</Button>
        </div>
      </DialogContent>
    </Dialog>}
    {stripeReceipt && <a href={stripeReceipt} className="inline-flex min-h-11 items-center justify-center gap-2 underline underline-offset-4" target="_blank" rel="noopener noreferrer">View original Stripe receipt <ExternalLink className="size-4" /></a>}
  </div>;
}
