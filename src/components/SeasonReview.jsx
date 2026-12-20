import React, { useState } from 'react';
import { Check, Camera } from 'lucide-react';
import { Button } from './ui/button';
import { Card } from './ui/card';
import { Input } from './ui/input';
import { usePlayerSession } from '../contexts/PlayerSessionContext';
import { teeTimes } from '../constants';
import { supabase } from '../supabaseClient';
import { authCallbackUrl } from '../lib/player-service';

async function photoData(file) {
  if (!file.type.startsWith('image/') || file.size > 20 * 1024 * 1024) {
    throw new Error('Choose a photo smaller than 20 MB.');
  }
  const image = new Image();
  image.src = URL.createObjectURL(file);
  try {
    await image.decode();
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 360;
    const size = Math.min(image.naturalWidth, image.naturalHeight);
    canvas.getContext('2d').drawImage(image, (image.naturalWidth-size)/2, (image.naturalHeight-size)/2,
      size, size, 0, 0, 360, 360);
    // A fresh JPEG strips the original file's metadata, including coordinates.
    return canvas.toDataURL('image/jpeg', 0.82).split(',')[1];
  } catch {
    throw new Error('We couldn’t open that photo. Try a JPEG or PNG.');
  } finally { URL.revokeObjectURL(image.src); }
}

const headings = ['Contact and photo','Tee time preferences','Handicap'];
export default function SeasonReview({ onDone }) {
  const { user, profile: { season }, availability, saveSeason, isDemo } = usePlayerSession();
  const [step,setStep] = useState(0);
  const [phone,setPhone] = useState(season.phone || '');
  const [email,setEmail] = useState(user.new_email || user.email);
  const [photo,setPhoto] = useState(season.photo);
  const [times,setTimes] = useState(() => teeTimes.filter(t => availability.includes(t)));
  const [id,setId] = useState(season.handicap_id || '');
  const [index,setIndex] = useState(String(season.handicap ?? ''));
  const [error,setError] = useState('');
  const [busy,setBusy] = useState(false);
  const [sent,setSent] = useState(Boolean(user.new_email));
  const changingEmail = email.trim().toLowerCase() !== user.email.toLowerCase();
  const heading = React.useRef(null);
  function go(next) {
    setStep(next);
    setError('');
    requestAnimationFrame(() => heading.current?.focus());
  }
  async function upload(event) {
    const file = event.target.files[0];
    if (!file) return;
    event.target.value = '';
    setBusy(true);
    setError('');
    try { setPhoto(await photoData(file)); }
    catch (e) { setError(e.message); }
    finally { setBusy(false); }
  }
  async function submit(e) {
    e.preventDefault();
    if (busy) return;
    setError('');
    if (step === 0) {
      if (changingEmail) {
        if (isDemo) return setError('Use the sample email in this preview.');
        setBusy(true);
        try {
          const result = await supabase.auth.updateUser({ email: email.trim() },
            { emailRedirectTo: authCallbackUrl(window.location.origin) });
          if (result.error) throw result.error;
          setSent(true);
        } catch { setError('We couldn’t send the email change. Try again or contact the commissioner.'); }
        finally { setBusy(false); }
        return;
      }
      if (!/^\+?[0-9 ().-]+$/.test(phone.trim()) || !/^\d{7,15}$/.test(phone.replace(/\D/g,''))) {
        return setError('Enter a valid phone number with area code.');
      }
      if (!photo) return setError('Add your profile photo to continue.');
      return go(1);
    }
    if (step === 1) {
      if (times.length < 5) return setError('Select at least 5 different tee times.');
      return go(2);
    }
    if (!/\d/.test(id) || !index.trim() || !Number.isFinite(Number(index))) {
      return setError('Check your handicap ID and 18-hole index.');
    }
    setBusy(true);
    try {
      await saveSeason({ email: user.email, phone: phone.trim(), photo, availability: times,
        handicap_id: id.trim(), handicap: Number(index) });
      onDone();
    } catch (cause) { setError(cause.message); }
    finally { setBusy(false); }
  }
  return <Card className="mx-auto max-w-lg space-y-5 p-5 sm:p-7">
    <div>
      <p className="page-eyebrow">2027 player setup · Step {step+1} of 3</p>
      <div className="my-4 flex gap-2" aria-hidden="true">{headings.map((title,i) =>
        <span key={title} className={'h-1 flex-1 rounded-full '+(i<=step?'bg-forest-800':'bg-cream-300')} />)}</div>
      <h1 ref={heading} tabIndex={-1} className="page-heading">{headings[step]}</h1>
    </div>
    <form onSubmit={submit} className="space-y-5">
      {step === 0 && <>
        <p>Check the email and phone number the league should use to reach you.</p>
        <label className="block font-semibold">Email<Input type="email" autoComplete="email" required value={email}
          onChange={e=>{setEmail(e.target.value);setSent(false);}} className="mt-1 font-normal"/></label>
        {changingEmail ? <p role="status">{sent ? 'Check your old and new inboxes for confirmation links. Return here after verifying your new sign-in email.' :
          'This changes your sign-in email. Verify the new address before finishing setup.'}</p> : <>
          {season.email && season.email.toLowerCase()!==user.email.toLowerCase() && <p className="break-words">Saving will replace {season.email} with your verified address.</p>}
          <label className="block font-semibold">Phone number<Input required type="tel" autoComplete="tel" maxLength={40}
            value={phone} onChange={e=>setPhone(e.target.value)} className="mt-1 font-normal" /></label>
          <div className="flex items-center gap-4">
            {photo ? <img className="size-20 rounded-full" alt="Your profile" src={'data:image/jpeg;base64,'+photo} /> :
              <span className="grid size-20 shrink-0 place-items-center rounded-full bg-cream-200"><Camera aria-hidden="true"/></span>}
            <div><p className="font-semibold">Profile photo (required)</p>
              <label className="relative inline-flex min-h-11 cursor-pointer items-center underline focus-within:ring-2">
                {photo?'Change photo':'Add photo'}
                <input type="file" accept="image/*" disabled={busy} onChange={upload} className="sr-only" />
              </label></div>
          </div>
          <p className="text-sm text-charcoal-600">Your photo stays private. You’ll save all three steps together at the end.</p>
        </>}
      </>}
      {step === 1 && <fieldset>
        <legend>Choose at least 5 Monday tee times you can reliably make. These preferences apply to future schedules.</legend>
        <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-3">{teeTimes.map(time=>{
          const checked = times.includes(time);
          return <label key={time} className={'flex min-h-12 cursor-pointer items-center justify-center gap-1 rounded-lg border text-sm font-semibold focus-within:ring-2 focus-within:ring-offset-2 '+(checked?'bg-forest-900 text-white':'')}>
            <input className="sr-only" type="checkbox" checked={checked} onChange={()=>
              setTimes(teeTimes.filter(t=>t===time?!checked:times.includes(t)))}/>
            {checked && <Check className="size-4" aria-hidden="true"/>}{time}</label>;
        })}</div>
        <p aria-live="polite" className="mt-3 text-sm">{times.length} of {teeTimes.length} times selected · Minimum 5</p>
      </fieldset>}
      {step === 2 && <>
        <p>Compare both entries with your current handicap record. Correct either one before saving.</p>
        <label className="block font-semibold">Handicap ID (GHIN or CDGA)<Input required maxLength={40} value={id}
          onChange={e=>setId(e.target.value)} className="mt-1 font-normal" /></label>
        <label className="block font-semibold">18-hole handicap index<Input required type="number" min="-10" max="54" step="0.1"
          value={index} onChange={e=>setIndex(e.target.value)} className="mt-1 font-normal" /></label>
        <p className="text-sm text-charcoal-600">For a plus handicap, enter a negative number. Past scores stay as recorded.</p>
        <label className="flex items-start gap-3"><input required type="checkbox" className="mt-0.5 size-5 shrink-0 accent-forest-900" />
          I’ve checked my handicap ID and index.</label>
      </>}
      {error && <p role="alert" className="text-destructive">{error}</p>}
      <Button className="h-12 w-full text-base" disabled={busy || (changingEmail && sent)}>
        {busy?'Please wait…':changingEmail?'Verify new email':['Confirm contact and photo','Confirm tee times','Save all three steps'][step]}
      </Button>
      {step>0 && <Button type="button" variant="outline" className="w-full" disabled={busy} onClick={()=>go(step-1)}>Back</Button>}
    </form>
    {season.complete && <Button variant="ghost" disabled={busy} onClick={()=>onDone(false)}>Cancel changes</Button>}
  </Card>;
}
