import type { FurnitureType } from '../types/architecture';

export interface RoomStarterPiece {
  type: FurnitureType;
  position: [number, number, number];
  rotationY: number;
  color: string;
}

export interface RoomStarterSet {
  id: string;
  label: string;
  icon: string;
  tagline: string;
  pieces: RoomStarterPiece[];
}

/**
 * Curated, non-overlapping one-click room bundles tailored for the 20'x16' Starter Cottage.
 * Great for instant inspiration before players nudge, rotate, or swap individual pieces!
 */
export const ROOM_STARTER_SETS: RoomStarterSet[] = [
  {
    id: 'cozy-living',
    label: 'Cozy Living Nook',
    icon: '🛋️',
    tagline: 'Sofa, coffee table, rug, floor lamp & bookshelf',
    pieces: [
      { type: 'rug', position: [-4.5, 0, -3.5], rotationY: 0, color: '#e6d3b3' },
      { type: 'sofa', position: [-4.5, 0, -6.2], rotationY: 0, color: '#9db59b' },
      { type: 'coffeetable', position: [-4.5, 0, -3.4], rotationY: 0, color: '#c49a6c' },
      { type: 'candelabra', position: [-4.5, 1.5, -3.4], rotationY: 0, color: '#e6b85c' },
      { type: 'lamp', position: [-8.4, 0, -6.4], rotationY: 0, color: '#f7d58b' },
      { type: 'bookshelf', position: [-0.2, 0, -7.0], rotationY: 0, color: '#8d5b3c' },
    ],
  },
  {
    id: 'farmhouse-kitchen',
    label: 'Farmhouse Kitchen',
    icon: '🍳',
    tagline: 'Stove, fridge, sink counter, dining table & fresh cookies',
    pieces: [
      { type: 'stove', position: [8.2, 0, -6.4], rotationY: 0, color: '#e2e8f0' },
      { type: 'fridge', position: [5.2, 0, -6.5], rotationY: 0, color: '#dbeafe' },
      { type: 'counter', position: [8.2, 0, -2.5], rotationY: -Math.PI / 2, color: '#f5ebe0' },
      { type: 'table', position: [3.2, 0, -1.8], rotationY: 0, color: '#c49a6c' },
      { type: 'cookieplate', position: [3.2, 1.9, -1.8], rotationY: 0, color: '#d4a373' },
    ],
  },
  {
    id: 'storybook-study',
    label: 'Storybook Study',
    icon: '📚',
    tagline: 'Tech desk, office chair, reading stand & treasure chest',
    pieces: [
      { type: 'techdesk', position: [6.8, 0, 2.5], rotationY: -Math.PI / 2, color: '#64748b' },
      { type: 'officechair', position: [4.8, 0, 2.5], rotationY: Math.PI / 2, color: '#5b7fa6' },
      { type: 'bookstand', position: [8.4, 0, 6.2], rotationY: Math.PI, color: '#8d5b3c' },
      { type: 'treasurechest', position: [-6.8, 0, 5.2], rotationY: Math.PI / 2, color: '#d4a037' },
    ],
  },
];
