import type { Restaurant } from "../types/Restaurant";

// 外部通信なしで表示できる、写真とプロフィール画像の代替。
export function placeholder(label: string, color: string): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200">
    <rect width="200" height="200" fill="${color}"/>
    <text x="100" y="117" font-size="48" text-anchor="middle" fill="white">${label}</text>
  </svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

const createdAt = new Date("2026-12-01T12:00:00+09:00");
const shibuya = { country: "日本", prefecture: "東京都", municipality: "渋谷区" };
const card = { id: 1, name: "クレジットカード" };

export const restaurants: Restaurant[] = [
  {
    id: 1,
    name: "トラットリア 灯り",
    address: { ...shibuya, streetNumber: "道玄坂1-2-3", buildingName: "灯りビル", floor: "2F" },
    access: "渋谷駅から徒歩5分",
    genre: [
      { genreId: 1, name: "イタリアン", createdAt },
      { genreId: 2, name: "ワインバー", createdAt },
    ],
    stars: 4.3,
    Reviews: [{ id: 1, userId: 2, content: "窓際の席でゆっくり話せました。", createdAt }],
    photos: [
      { id: 1, url: placeholder("店内", "#99553f"), createdAt },
      { id: 2, url: placeholder("料理", "#ac7334"), createdAt },
    ],
    detail: {
      telephone: "03-0000-0001", reservation: true, openingHours: "17:00〜23:00",
      budget: "3,000〜4,000円", payment: card, facility: { id: 1, name: "個室" },
    },
  },
  {
    id: 2,
    name: "炭火と旬菜 こまち",
    address: { ...shibuya, streetNumber: "桜丘町2-3-4", buildingName: "桜丘館", floor: "1F" },
    access: "渋谷駅から徒歩3分",
    genre: [{ genreId: 3, name: "居酒屋", createdAt }],
    stars: 4.1,
    Reviews: [{ id: 2, userId: 3, content: "炭火焼きの野菜がおすすめです。", createdAt }],
    photos: [{ id: 3, url: placeholder("炭火", "#456454"), createdAt }],
    detail: {
      telephone: "03-0000-0002", reservation: true, openingHours: "17:30〜23:30",
      budget: "3,500〜4,500円", payment: card, facility: { id: 2, name: "掘りごたつ" },
    },
  },
  {
    id: 3,
    name: "カフェ 青い屋根",
    address: { ...shibuya, streetNumber: "神南1-2-3", buildingName: "", floor: "" },
    access: "渋谷駅から徒歩8分",
    genre: [{ genreId: 4, name: "カフェ", createdAt }],
    stars: 3.9,
    Reviews: [],
    photos: [],
    detail: {
      telephone: "03-0000-0003", reservation: false, openingHours: "11:00〜22:00",
      budget: "2,000〜3,000円", payment: { id: 2, name: "現金" },
      facility: { id: 3, name: "テラス席" },
    },
  },
];
