export type Photo = {
  id: string;
  title: string;
  category: string;
  location: string;
  url: string;
  kind?: "photo" | "video";
};
export type Settings = {
  name: string;
  headline: string;
  intro: string;
  email: string;
};
export type Inquiry = {
  id: string;
  name: string;
  email: string;
  service: string;
  budget: number;
  date: string;
  message: string;
  status: "pending" | "approved" | "declined";
};
export const settings: Settings = {
  name: "jhedver tan",
  headline: "Making moments count.\nAlways.",
  intro:
    "Honest moments, thoughtfully captured. A collection of love, life, and everything that makes it yours.",
  email: "jhedvertanphotography@gmail.com",
};
export const photos: Photo[] = [];

const placeholderImages = new Set([
  "photo-1519741497674-611481863552",
  "photo-1534528741775-53994a69daeb",
  "photo-1476514525535-07fb3b4ae5f1",
  "photo-1519225421980-715cb0215aed",
  "photo-1516589178581-6cd7833ae3b2",
  "photo-1511795409834-ef04bbd61622",
  "photo-1441974231531-c6227db76b6e",
  "photo-1522673607200-164d1b6ce486",
  "photo-1524504388940-b1c1722653e1",
]);

export function removePlaceholderPhotos(items: Photo[]): Photo[] {
  return items.filter((photo) => {
    if (!/^[1-9]$/.test(photo.id)) return true;
    try {
      const url = new URL(photo.url);
      return (
        url.hostname !== "images.unsplash.com" ||
        !placeholderImages.has(url.pathname.slice(1))
      );
    } catch {
      return true;
    }
  });
}

export const categories = [
  "All work",
  "Weddings",
  "Couples",
  "Portraits",
  "Lifestyle",
  "Events",
  "Films",
];
export const services = [
  {
    name: "Weddings",
    price: 15000,
    description:
      "From the quiet anticipation to the last dance. Your day, remembered honestly.",
  },
  {
    name: "Portraits & couples",
    price: 5000,
    description:
      "A little time to slow down and be yourself. Natural light, real connection.",
  },
  {
    name: "Events & films",
    price: 10000,
    description:
      "The people, the atmosphere, the in-between. Stories in stills and motion.",
  },
];
