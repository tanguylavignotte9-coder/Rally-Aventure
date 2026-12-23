// Noms de lieux, tirés à part pour que les changer ne modifie jamais le tracé.
/** Villes de départ, de bivouac et d'arrivée : sonorités du monde entier. */
export const VILLES = ['Norvik', 'Kallavik', 'Rosendal', 'Bjornes', 'Kilmora', 'Glenbrae', 'Fort Wallace', 'Silver Creek', 'Red Hollow', 'Eagle Point', 'Port Alder', 'Millstone', 'San Telmo', 'Puerto Lindo', 'Cerro Alto', 'Santa Brisa', 'Rio Claro', 'Vila Serena', 'Monteverde', 'Pietranera', 'Castelrosso', 'Saint-Aubrac', 'Pont-Vieux', 'Montclair', 'Kronstein', 'Altenbruck', 'Belaretch', 'Nova Gorka', 'Zelenka', 'Altin Dere', 'Ulaan Tal', 'Takamori', 'Shirogawa', 'Lung Shan', 'Baan Sai', 'Minh Loc', 'Waipuna', 'Kaimoana', 'Nakuri', 'Darrapur'];
/** Lieux-dits des secteurs : le mot suit le paysage dominant, le complément n'est jamais répété. */
export const SITES = {
  dunes: ['Dunes', 'Grandes Dunes', 'Mer de sable'], piste: ['Plateau', 'Désert', 'Grande Piste'], rocaille: ['Mesa', 'Crête', 'Éboulis'], montagne: ['Col', 'Passe', 'Lacets'], oued: ['Gorges', 'Canyon', 'Défilé'],
  chott: ['Salines', 'Lac Blanc', 'Miroir'], savane: ['Savane', 'Prairie', 'Hautes Herbes'], foret: ['Forêt', 'Grand Bois', 'Clairière'], plaine: ['Plaine', 'Vallée', 'Steppe'],
};
export const COMPLEMENTS = ['du Corbeau', 'des Vents', 'de l’Aigle', 'du Loup', 'de la Lune', 'des Trois Frères', 'du Silence', 'de l’Ours', 'des Mineurs', 'du Tonnerre', 'du Vieux Pont', 'des Géants', 'du Cavalier', 'de la Comète', 'du Renard', 'des Brumes', 'du Forgeron', 'de l’Orage', 'du Pèlerin', 'des Cigognes', 'du Phare', 'de l’Écho', 'du Bison', 'des Lanternes', 'du Dragon', 'de la Sentinelle', 'du Lynx', 'des Naufragés', 'du Cerf', 'de la Boussole', 'du Condor', 'des Sept Pierres'];

/** Nomme départ, arrivée, bivouacs et secteurs. R : hasard réservé aux noms. */
export function nommer(route, R) {
  const melange = (l) => { const a = [...l]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(R() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const villes = melange(VILLES), comp = melange(COMPLEMENTS);
  route.depart = villes[0]; route.arrivee = villes[1]; route.bivouacs.forEach((b, i) => (b.nom = villes[i + 2]));
  route.secteurs.forEach((q, i) => (q.nom = `${R.pick(SITES[q.terrain[0].id])} ${comp[i]}`));
}
