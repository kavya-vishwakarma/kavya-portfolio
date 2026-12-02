export const workCategories = ['Video work', 'Writing'] as const

export type WorkCategory = (typeof workCategories)[number]
