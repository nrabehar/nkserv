/** La plateforme compte en ariary. */
export const formatAriary = (value: number) => `${value.toLocaleString('fr-FR', { maximumFractionDigits: 2 })} Ar`
