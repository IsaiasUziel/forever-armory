import type { Language } from './types';

export const slotNames: Record<Language, Record<string, string>> = {
  en: {
    HEAD: 'Head', NECK: 'Neck', SHOULDER: 'Shoulders', BACK: 'Back', CHEST: 'Chest',
    SHIRT: 'Shirt', TABARD: 'Tabard', WRIST: 'Wrists', HANDS: 'Hands', WAIST: 'Waist',
    LEGS: 'Legs', FEET: 'Feet', FINGER_1: 'Ring 1', FINGER_2: 'Ring 2',
    TRINKET_1: 'Trinket 1', TRINKET_2: 'Trinket 2', MAIN_HAND: 'Main hand',
    OFF_HAND: 'Off hand', RANGED: 'Ranged', AMMO: 'Ammo',
  },
  es: {
    HEAD: 'Cabeza', NECK: 'Cuello', SHOULDER: 'Hombros', BACK: 'Espalda', CHEST: 'Pecho',
    SHIRT: 'Camisa', TABARD: 'Tabardo', WRIST: 'Muñecas', HANDS: 'Manos', WAIST: 'Cintura',
    LEGS: 'Piernas', FEET: 'Pies', FINGER_1: 'Anillo 1', FINGER_2: 'Anillo 2',
    TRINKET_1: 'Abalorio 1', TRINKET_2: 'Abalorio 2', MAIN_HAND: 'Mano derecha',
    OFF_HAND: 'Mano izquierda', RANGED: 'A distancia', AMMO: 'Munición',
  },
};
