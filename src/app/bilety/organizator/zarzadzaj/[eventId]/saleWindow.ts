type Dates = {
  sales_start_date: string;
  sales_start_time: string;
  sales_end_date: string;
  sales_end_time: string;
};

// Obie godziny podaje organizator w czasie polskim. Ostateczną kontrolę
// dostępnego czasu na płatność wykonuje serwer z uwzględnieniem zmiany czasu.
export function saleWindow(form: Dates, saved?: {sales_start?: string | null; sales_end?: string | null}) {
  if (!form.sales_start_date || !form.sales_start_time) {
    return { error: 'Ustaw datę i godzinę rozpoczęcia sprzedaży.' } as const;
  }
  if (!form.sales_end_date || !form.sales_end_time) {
    return { error: 'Ustaw datę i godzinę zakończenia sprzedaży.' } as const;
  }
  const start = form.sales_start_date + 'T' + form.sales_start_time;
  const end = form.sales_end_date + 'T' + form.sales_end_time;
  if (end <= start) {
    return { error: 'Koniec sprzedaży musi wypadać po jej rozpoczęciu.' } as const;
  }
  // Nie obcinaj sekund ani przesunięcia UTC przy edycji samej nazwy lub ceny.
  return { values: {
    sales_start: saved?.sales_start?.slice(0, 16) === start ? saved.sales_start : start,
    sales_end: saved?.sales_end?.slice(0, 16) === end ? saved.sales_end : end,
  } } as const;
}
