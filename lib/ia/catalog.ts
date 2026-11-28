// Catálogo del estilista IA. Lo usan la interfaz (componente) y el servidor
// (app/api/estilista), para que el servidor no dependa de datos enviados por el navegador.

export interface CatalogItem {
  id: number;
  name: string;
  category: string;
  colors: string[];
  price: string;
  image: string;
}

export const catalog: CatalogItem[] = [
  { id: 1, name: "Vestido Lino Mediterráneo", category: "Vestidos", colors: ["blanco", "beige", "terracota"], price: "$89.900", image: "https://images.unsplash.com/photo-1515372039744-b8f02a3ae446?w=400" },
  { id: 2, name: "Blusa Seda Nocturna", category: "Blusas", colors: ["negro", "vino", "azul marino"], price: "$54.900", image: "https://images.unsplash.com/photo-1503342217505-b0a15ec3261c?w=400" },
  { id: 3, name: "Jean Boyfriend Clásico", category: "Pantalones", colors: ["azul medio", "negro", "gris"], price: "$79.900", image: "https://images.unsplash.com/photo-1617178388553-a9d022974a5c?w=400" },
  { id: 4, name: "Chaqueta Oversize Camel", category: "Outerwear", colors: ["camel", "crema", "beige oscuro"], price: "$134.900", image: "https://images.unsplash.com/photo-1591047139829-d91aecb6caea?w=400" },
  { id: 5, name: "Falda Midi Floral", category: "Faldas", colors: ["verde salvia", "rosa palo", "mostaza"], price: "$64.900", image: "https://images.unsplash.com/photo-1583496661160-fb5218d0e1d1?w=400" },
  { id: 6, name: "Conjunto Lino Verano", category: "Conjuntos", colors: ["blanco roto", "celeste", "coral"], price: "$109.900", image: "https://images.unsplash.com/photo-1469334031218-e382a71b716b?w=400" },
];

export const GARMENT_CATEGORIES = ["Blusas", "Vestidos", "Pantalones", "Faldas", "Outerwear", "Conjuntos"];
