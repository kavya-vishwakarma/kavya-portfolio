import { WorksWheel } from '../../components/ui/works-wheel'
import type { Project } from '../../types/portfolio'

type VideoWorkWheelProps = {
  projects: Project[]
  onOpen: (project: Project) => void
}

export function VideoWorkWheel({ projects, onOpen }: VideoWorkWheelProps) {
  const videos = projects.filter((project) => project.category === 'Video work' && project.assets.some((asset) => asset.type.startsWith('video/')))
  return <WorksWheel items={videos.map((project) => ({ id: project.id, title: project.title, image: project.coverImage, onOpen: () => onOpen(project) }))} />
}
