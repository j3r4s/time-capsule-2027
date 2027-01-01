// Cities people can pick, by country, with latitude and longitude. Loaded only when someone is about to pick one.
const LIST = `SK Bratislava 48.15 17.11,Košice 48.72 21.26,Prešov 49 21.24,Žilina 49.22 18.74,Banská Bystrica 48.74 19.15,Nitra 48.31 18.09,Trnava 48.37 17.59,Trenčín 48.89 18.04,Martin 49.07 18.92,Poprad 49.06 20.3,Zvolen 48.58 19.13,Prievidza 48.77 18.62,Michalovce 48.75 21.92,Lučenec 48.33 19.67,Nové Zámky 47.99 18.16,Liptovský Mikuláš 49.08 19.61
CZ Prague 50.08 14.44,Brno 49.2 16.61,Ostrava 49.82 18.26,Plzeň 49.75 13.38,Olomouc 49.59 17.25,Liberec 50.77 15.06,České Budějovice 48.97 14.47,Zlín 49.22 17.67
AT Vienna 48.21 16.37,Graz 47.07 15.44,Linz 48.31 14.29,Salzburg 47.81 13.04,Innsbruck 47.27 11.39
HU Budapest 47.5 19.04,Debrecen 47.53 21.63,Győr 47.69 17.63,Szeged 46.25 20.15,Pécs 46.07 18.23
PL Warsaw 52.23 21.01,Kraków 50.06 19.94,Wrocław 51.11 17.03,Poznań 52.41 16.93,Gdańsk 54.35 18.65,Łódź 51.76 19.46,Katowice 50.26 19.02
DE Berlin 52.52 13.41,Munich 48.14 11.58,Hamburg 53.55 9.99,Cologne 50.94 6.96,Frankfurt 50.11 8.68,Stuttgart 48.78 9.18,Leipzig 51.34 12.37,Dresden 51.05 13.74,Nuremberg 49.45 11.08,Bremen 53.08 8.8,Hanover 52.37 9.73,Düsseldorf 51.23 6.78,Freiburg 48 7.84
CH Zurich 47.37 8.54,Geneva 46.2 6.14,Basel 47.56 7.59,Bern 46.95 7.45,Lausanne 46.52 6.63
FR Paris 48.86 2.35,Lyon 45.76 4.84,Marseille 43.3 5.37,Toulouse 43.6 1.44,Bordeaux 44.84 -0.58,Lille 50.63 3.06,Nice 43.71 7.26,Nantes 47.22 -1.55,Strasbourg 48.57 7.75
GB London 51.51 -0.13,Manchester 53.48 -2.24,Birmingham 52.48 -1.9,Leeds 53.8 -1.55,Glasgow 55.86 -4.25,Edinburgh 55.95 -3.19,Bristol 51.45 -2.59,Liverpool 53.41 -2.98,Cardiff 51.48 -3.18,Belfast 54.6 -5.93
IE Dublin 53.35 -6.26,Cork 51.9 -8.47,Galway 53.27 -9.05
NL Amsterdam 52.37 4.9,Rotterdam 51.92 4.48,Utrecht 52.09 5.12,Eindhoven 51.44 5.47,Groningen 53.22 6.57
BE Brussels 50.85 4.35,Antwerp 51.22 4.4,Ghent 51.05 3.72
LU Luxembourg 49.61 6.13
IT Rome 41.9 12.5,Milan 45.46 9.19,Naples 40.85 14.27,Turin 45.07 7.69,Bologna 44.49 11.34,Florence 43.77 11.26,Venice 45.44 12.32,Palermo 38.12 13.36
ES Madrid 40.42 -3.7,Barcelona 41.39 2.17,Valencia 39.47 -0.38,Seville 37.39 -5.98,Bilbao 43.26 -2.93,Málaga 36.72 -4.42,Palma 39.57 2.65
PT Lisbon 38.72 -9.14,Porto 41.15 -8.61
DK Copenhagen 55.68 12.57,Aarhus 56.16 10.2
SE Stockholm 59.33 18.07,Gothenburg 57.71 11.97,Malmö 55.6 13
NO Oslo 59.91 10.75,Bergen 60.39 5.32,Trondheim 63.43 10.4
FI Helsinki 60.17 24.94,Tampere 61.5 23.76
IS Reykjavík 64.15 -21.94
EE Tallinn 59.44 24.75
LV Riga 56.95 24.11
LT Vilnius 54.69 25.28
UA Kyiv 50.45 30.52,Lviv 49.84 24.03,Odesa 46.48 30.72,Uzhhorod 48.62 22.29
RO Bucharest 44.43 26.1,Cluj-Napoca 46.77 23.6,Timișoara 45.75 21.23
BG Sofia 42.7 23.32,Plovdiv 42.14 24.75
SI Ljubljana 46.06 14.51
HR Zagreb 45.82 15.98,Split 43.51 16.44
RS Belgrade 44.79 20.45,Novi Sad 45.25 19.84
BA Sarajevo 43.86 18.41
GR Athens 37.98 23.73,Thessaloniki 40.64 22.94
CY Nicosia 35.17 33.36
MT Valletta 35.9 14.51
TR Istanbul 41.01 28.98,Ankara 39.93 32.86,Izmir 38.42 27.14
US New York 40.71 -74.01,Los Angeles 34.05 -118.24,Chicago 41.88 -87.63,San Francisco 37.77 -122.42,Seattle 47.61 -122.33,Boston 42.36 -71.06,Austin 30.27 -97.74,Houston 29.76 -95.37,Dallas 32.78 -96.8,Miami 25.76 -80.19,Atlanta 33.75 -84.39,Denver 39.74 -104.99,Washington 38.91 -77.04,Philadelphia 39.95 -75.17,Phoenix 33.45 -112.07,San Diego 32.72 -117.16,Portland 45.52 -122.68,Minneapolis 44.98 -93.27,Detroit 42.33 -83.05,Nashville 36.16 -86.78,Honolulu 21.31 -157.86
CA Toronto 43.65 -79.38,Montreal 45.5 -73.57,Vancouver 49.28 -123.12,Calgary 51.05 -114.07,Ottawa 45.42 -75.7
MX Mexico City 19.43 -99.13,Guadalajara 20.67 -103.35
BR São Paulo -23.55 -46.63,Rio de Janeiro -22.91 -43.17,Brasília -15.79 -47.88
AR Buenos Aires -34.6 -58.38
CL Santiago -33.45 -70.67
CO Bogotá 4.71 -74.07,Medellín 6.25 -75.56
PE Lima -12.05 -77.04
EG Cairo 30.04 31.24
MA Casablanca 33.57 -7.59
NG Lagos 6.52 3.38
KE Nairobi -1.29 36.82
ZA Cape Town -33.92 18.42,Johannesburg -26.2 28.05
IL Tel Aviv 32.09 34.78
AE Dubai 25.2 55.27
IN Mumbai 19.08 72.88,Delhi 28.61 77.21,Bengaluru 12.97 77.59
TH Bangkok 13.76 100.5
VN Hanoi 21.03 105.85,Ho Chi Minh City 10.82 106.63
SG Singapore 1.35 103.82
ID Jakarta -6.21 106.85
PH Manila 14.6 120.98
CN Beijing 39.9 116.41,Shanghai 31.23 121.47
HK Hong Kong 22.32 114.17
TW Taipei 25.03 121.57
KR Seoul 37.57 126.98
JP Tokyo 35.68 139.69,Osaka 34.69 135.5
AU Sydney -33.87 151.21,Melbourne -37.81 144.96,Brisbane -27.47 153.03,Perth -31.95 115.86
NZ Auckland -36.85 174.76,Wellington -41.29 174.78`;
const country = new Intl.DisplayNames(['en'], { type: 'region' });
export const CITIES = LIST.split('\n').flatMap((row) => row.slice(3).split(',').map((c) => {
  const [, name, lat, lng] = c.match(/^(.+) (-?[\d.]+) (-?[\d.]+)$/)!;
  return { name, full: `${name}, ${country.of(row.slice(0, 2))}`, at: [Number(lat), Number(lng)] as [number, number] };
}));
const plain = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ł/gi, 'l').trim().toLowerCase();
// Works without accents, and with or without the country.
export const findCity = (typed: string) => CITIES.find((c) => plain(c.full) === plain(typed)) ?? CITIES.find((c) => plain(c.name) === plain(typed));
