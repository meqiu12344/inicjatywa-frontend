export const defaultDonation = { make_donation: false, donation_amount: 0 };

type SubmissionChoices = {
  needs_poster: boolean;
  ai_poster_amount: number;
  make_donation: boolean;
  donation_amount: number;
};

// Keep the amount on the button and the choice of payment flow in sync.
// A poster order replaces support. A previous amount alone is never consent.
export function eventSubmission(form: SubmissionChoices, trusted: boolean) {
  if (form.needs_poster) {
    return { kind: 'ai_poster', amount: form.ai_poster_amount, label: `Zapłać ${form.ai_poster_amount} zł za plakat` } as const;
  }
  if (form.make_donation) {
    if (form.donation_amount <= 0) {
      return { kind: 'choose_donation', amount: 0, label: 'Wybierz kwotę darowizny' } as const;
    }
    return { kind: 'donation', amount: form.donation_amount, label: `Przekaż darowiznę · ${form.donation_amount} zł` } as const;
  }
  return {
    kind: 'free', amount: 0,
    label: trusted ? 'Opublikuj bez wpłaty' : 'Wyślij do sprawdzenia bez wpłaty',
  } as const;
}
