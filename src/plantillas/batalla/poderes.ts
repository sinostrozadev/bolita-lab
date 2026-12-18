/**
 * Nombres y colores de los PODERES (pedido de Santiago, 18-12: nombres propios, inventados, en español, cortos y
 * memorables; nada de marcas ni de juegos/animes). Un solo lugar: lo usan el relato, los rótulos, el HUD y el audio.
 */
export type ClavePoder = 'laser' | 'sierra' | 'misiles' | 'x2' | 'escudo' | 'botiquin' | 'pinchos' | 'puerta-div2' | 'puerta-x2';
export const PODERES: Record<ClavePoder, { nombre: string; color: string; corto: string }> = {
  laser: { nombre: 'RAYO CENTELLA', color: '#2EF2FF', corto: 'RAYO' },
  sierra: { nombre: 'SIERRA LOCA', color: '#FF8A3D', corto: 'SIERRA' },
  misiles: { nombre: 'ENJAMBRE BUM', color: '#FF3DCA', corto: 'ENJAMBRE' },
  x2: { nombre: 'FURIA DOBLE', color: '#FFE23D', corto: 'FURIA' },
  escudo: { nombre: 'BURBUJA TITÁN', color: '#8FD8FF', corto: 'BURBUJA' },
  botiquin: { nombre: 'SOPA DE ABUELA', color: '#3DFF8F', corto: 'SOPA' },
  pinchos: { nombre: 'CAMPO DE ERIZOS', color: '#FF4D5B', corto: 'ERIZOS' },
  'puerta-div2': { nombre: 'PUERTA MITAD', color: '#FF4D5B', corto: '÷2' },
  'puerta-x2': { nombre: 'PUERTA DOBLE', color: '#FFE23D', corto: '×2' },
};
