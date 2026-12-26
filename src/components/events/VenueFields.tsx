'use client';

import { useState } from 'react';
import type { UseFormRegisterReturn } from 'react-hook-form';

export function VenueCountry({ field }: { field: UseFormRegisterReturn }) {
  return (
    <label className="block text-sm font-medium text-gray-700">
      Kod kraju
      <input {...field} required maxLength={2} pattern="[a-zA-Z]{2}" autoCapitalize="characters"
        placeholder="np. AT" className="input mt-2 block w-28 uppercase" />
      <span className="mt-1 block text-xs text-gray-500">Wpisz dwie litery, np. AT dla Austrii.</span>
    </label>
  );
}

interface CoordinateProps {
  latitude: UseFormRegisterReturn;
  longitude: UseFormRegisterReturn;
  onPoint: (lat: number, lng: number) => void;
}

export function VenueCoordinates({ latitude, longitude, onPoint }: CoordinateProps) {
  const [visible, setVisible] = useState(false);
  return (
    <div className="mt-4">
      <button type="button" onClick={() => setVisible(!visible)} aria-expanded={visible}
        className="text-sm text-primary-600 hover:text-primary-700 underline">
        {visible ? 'Ukryj ręczne współrzędne' : 'Wpisz współrzędne ręcznie'}
      </button>
      {visible && (
        <div className="mt-3 space-y-3 rounded-lg border border-blue-200 bg-blue-50 p-4 text-sm">
          <label className="block font-medium text-gray-700">
            Wklej współrzędne z Map Google
            <input type="text" className="input mt-2 w-full" placeholder="np. 49.6210, 20.2540"
              onChange={event => {
                const match = event.target.value.trim().match(
                  /^(-?\d{1,3}(?:[.,]\d+)?)\s*[,; ]\s*(-?\d{1,3}(?:[.,]\d+)?)$/
                );
                if (match) onPoint(Number(match[1].replace(',', '.')), Number(match[2].replace(',', '.')));
              }} />
          </label>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <label className="block font-medium text-gray-700">
              Szerokość (latitude)
              <input type="number" step="any" min={-90} max={90} {...latitude}
                className="input mt-2 w-full" placeholder="np. 49.6210" />
            </label>
            <label className="block font-medium text-gray-700">
              Długość (longitude)
              <input type="number" step="any" min={-180} max={180} {...longitude}
                className="input mt-2 w-full" placeholder="np. 20.2540" />
            </label>
          </div>
          <p className="text-xs text-gray-600">Po zmianie adresu sprawdź, czy pinezka wskazuje właściwe miejsce.</p>
        </div>
      )}
    </div>
  );
}
