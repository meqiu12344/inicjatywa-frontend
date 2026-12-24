import type { Metadata } from 'next';
import { MapPinned } from 'lucide-react';
import MapPageClient from './MapPageClient';

export const metadata: Metadata = {
  title: 'Mapa wydarzeń katolickich',
  description: 'Sprawdź, gdzie odbywają się rekolekcje, koncerty i spotkania. Znajdź wydarzenia na dziś lub na weekend i wyznacz trasę dojazdu.',
  alternates: { canonical: '/mapa' },
};

export default function MapPage() {
  return (
    <div className="mx-auto max-w-[1440px] px-3 py-4 sm:px-6 lg:py-6">
      <h1 className="mb-3 flex items-center gap-2 text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
        <MapPinned className="shrink-0 text-primary-600" size={30} aria-hidden /> Mapa wydarzeń
      </h1>
      <p className="mb-3 text-sm text-slate-600">Mapa testowa obejmuje do 40 wydarzeń z lokalizacją.</p>
      <MapPageClient />
    </div>
  );
}
