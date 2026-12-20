export const avatar_base_blended = {
  id: 'avatar_base_blended',
  file: 'avatar_base_blended.glb',
  modelUrl: '/models/avatar/avatar_base_blended.glb',
  category: 'avatar',
  standingHeightFt: 5.3,
  collisionRadiusFt: 0.85,
  seatedThighOffsetFt: 1.905,
  sockets: {
    headTop: 'Socket_Head_Top',
    faceEyes: 'Socket_Face_Eyes',
    handL: 'Socket_Hand_L',
    handR: 'Socket_Hand_R',
  },
  toggleableAccessories: ['Acc_Glasses_Round', 'Hair_Short_Layered', 'Hair_Bangs_01'],
  recolorableMaterials: [
    'Mat_Avatar_Skin',
    'Mat_Avatar_Hair',
    'Mat_Cloth_Shirt',
    'Mat_Cloth_Pants',
    'Mat_Cloth_Shoes',
  ],
} as const;

export type AvatarBaseBlendedSpec = typeof avatar_base_blended;
