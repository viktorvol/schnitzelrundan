// Kvällens karaktärer. Varje domare väljer en karaktär i stället för att skriva sitt namn.
// Listan här är standard; arrangören kan ändra, lägga till och ta bort karaktärer i adminpanelen
// (sparas i config/event.characters). De riktiga namnen finns med med deras godkännande.
import type { Character, Config } from './model';

export const DEFAULT_CHARACTERS: Character[] = [
  { id: 'harald', name: 'Harald Schnix', title: 'Riskkapitalist', who: 'Fredrik Östlund', emoji: '💼' },
  { id: 'friedrich', name: 'Friedrich Schnietzche', title: 'Tysk filosof', who: 'Andreas Palm', emoji: '🧐' },
  { id: 'arga', name: 'Arga Schnitzaren', title: 'Självscannare', who: 'Viktor Larsson', emoji: '😤' },
  { id: 'schnitte', name: 'Schnitte Schnitzon', title: 'På Spåret-vinnare', who: 'Arvid Henriksson', emoji: '🚂' },
  { id: 'josef', name: 'Josef Schnitzl', title: 'Familjefar', who: 'Daniel Granath', emoji: '👨‍👧‍👦' },
  { id: 'zlatan', name: 'Zlatan Ibrahimoschnitz', title: 'Fotbollsgud', who: 'Oskar Lindström', emoji: '⚽' },
  { id: 'richard', name: 'Richard Schnixon', title: 'Före detta president', who: 'Albin Swartz Håkansson', emoji: '🎙️' },
  { id: 'gottfried', name: 'Gottfried Liebschnitz', title: 'Matematiker', who: 'Oscar Olsson', emoji: '🧮' },
];

export const characters = (cfg: Config | null): Character[] =>
  cfg?.characters?.length ? cfg.characters : DEFAULT_CHARACTERS;
export const charOf = (list: Character[], nick?: string) => (nick ? list.find(c => c.id === nick) : undefined);
/** Namnet som visas för en domare: karaktärens namn, annars det gamla fritextnamnet. */
export const displayName = (list: Character[], nick?: string) => charOf(list, nick)?.name ?? (nick || 'Namnlös');
export const avatar = (list: Character[], nick?: string) => charOf(list, nick)?.emoji ?? '🙂';
export const newCharId = () => 'c' + Date.now().toString(36).slice(-6) + Math.random().toString(36).slice(2, 4);
