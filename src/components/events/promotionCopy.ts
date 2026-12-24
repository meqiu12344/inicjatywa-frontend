import { Calendar, Eye, MousePointer, Users } from 'lucide-react';

export const promotionBenefits = [
  {
    icon: Eye,
    title: 'Wyróżnienie na stronie głównej',
    description: 'Po aktywacji wydarzenie trafi do sekcji „Promowane wydarzenia”.',
  },
  {
    icon: Calendar,
    title: 'Okres promocji',
    description: 'W zależności od pakietu wyróżnienie trwa 7, 14 lub 30 dni.',
  },
  {
    icon: MousePointer,
    title: 'Statystyki promocji',
    description: 'Sprawdzisz wyświetlenia i kliknięcia. CTR pokazuje, ile kliknięć przypada na 100 wyświetleń.',
  },
  {
    icon: Users,
    title: 'Zainteresowanie uczestników',
    description: 'To uczestnicy decydują o zapisach. Zakup promocji nie gwarantuje określonej liczby wyświetleń ani zgłoszeń.',
  },
];

export const goldSearch = 'Najwyższy priorytet w wynikach wyszukiwania';
export const goldNewsletter = 'Możliwość wyróżnienia w newsletterze (do 3 nadchodzących wydarzeń Gold w wydaniu)';

// The older offer API still describes a guaranteed position and newsletter placement.
// Only adjust those labels. Prices, eligibility and other benefits come from the offer.
export function promotionFeature(feature: string) {
  if (feature === 'Najwyższa pozycja w wynikach wyszukiwania') return goldSearch;
  if (feature === 'Wyróżnienie w cotygodniowym newsletterze') return goldNewsletter;
  return feature;
}
