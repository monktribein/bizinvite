/** The pasted Google Maps link when there is one, otherwise a map search for the address. */
export function mapLink(place: {
  googleMapsUrl?: string | null;
  name?: string | null;
  address?: string | null;
  city?: string | null;
}): string | undefined {
  if (place.googleMapsUrl) return place.googleMapsUrl;
  const query = [place.name, place.address, place.city].filter(Boolean).join(", ");
  return query ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}` : undefined;
}

/** Where one function happens: its own venue when set, otherwise the event venue. */
export function functionPlace(
  session: { venueName?: string | null; venueAddress?: string | null; googleMapsUrl?: string | null },
  venue?: { name?: string | null; address?: string | null; city?: string | null; googleMapsUrl?: string | null } | null
) {
  const own = Boolean(session.venueName || session.venueAddress || session.googleMapsUrl);
  const name = (own ? session.venueName : venue?.name) || undefined;
  const address = (own ? session.venueAddress : [venue?.address, venue?.city].filter(Boolean).join(", ")) || undefined;
  return { name, address, mapUrl: mapLink(own ? { googleMapsUrl: session.googleMapsUrl, name, address } : (venue ?? {})) };
}
