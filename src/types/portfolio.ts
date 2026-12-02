export type PortfolioAsset = { name: string; type: string; url: string }

export type Project = {
  id: string
  title: string
  category: string
  description: string
  objective: string
  role: string
  contribution: string
  process: string
  deliverables: string[]
  displayOrder: number
  coverImage: string | null
  assets: PortfolioAsset[]
}

export type PortfolioProfile = { email?: string; linkedin?: string; instagram?: string; resume?: string }

export type PortfolioResponse = { projects: Project[]; profile: PortfolioProfile }
