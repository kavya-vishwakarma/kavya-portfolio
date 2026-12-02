export const sections = [
  { id: 'hero', label: 'Introduction' },
  { id: 'about', label: 'About' },
  { id: 'expertise', label: 'Expertise' },
  { id: 'work', label: 'Selected work' },
  { id: 'experience', label: 'Experience' },
  { id: 'contact', label: 'Contact' },
] as const

export const expertise = [
  { number: '01', title: 'Copywriting', text: 'Brand messaging, creative writing, campaign copy, captions, taglines and compelling communication that connects with audiences.', mark: 'Aa' },
  { number: '02', title: 'Public Relations', text: 'Strategic communication, media research, brand reputation, public communication and audience relationship building.', mark: 'PR' },
  { number: '03', title: 'Advertising', text: 'Creative campaign conceptualisation, advertising communication, brand positioning and ideas that make brands memorable.', mark: 'AD' },
  { number: '04', title: 'Digital Marketing', text: 'SEO, SEM, social media marketing, content planning, digital campaigns and performance analysis.', mark: '↗' },
  { number: '05', title: 'Scriptwriting', text: 'Creative scripts for reels, promotional films, brand videos, voiceovers and visual storytelling.', mark: '…' },
  { number: '06', title: 'Social Media Strategy', text: 'Content calendars, platform management, creative direction, audience engagement, trend research and social media performance tracking.', mark: '#' },
]

export const experience = [
  { period: '2023 — Present', organization: 'Freelance', role: 'Copywriter · Scriptwriter · Creative Content', detail: 'Working on creative writing, scripts, brand communication and content development across different projects and industries.' },
  { period: 'July — September 2025', organization: 'Ritam Digital Media Foundation', role: 'Media Research Intern', detail: 'Monitored media and PR campaigns, researched influencer trends and audience engagement, and supported brand storytelling and marketing strategy.' },
  { period: 'December 2025 — February 2026', organization: 'Sheryians Coding School', role: 'Social Media Coordinator', detail: 'Managed social media content and posting schedules, worked on audience engagement, and contributed to cinematography and sound control in production.' },
  { period: 'May 2026 — Present', organization: 'Sociyo Communication Pvt. Ltd.', role: 'Social Media Marketing Intern', detail: 'Working on social media strategy, content planning, creative development, captions, reels and platform management. Researching trends and competitors, monitoring performance metrics and preparing social media reports.' },
]

// Project records stay empty until approved portfolio work is supplied.
export const contact = {
  email: 'kavyavishwakarma60000@gmail.com',
  linkedin: 'https://www.linkedin.com/in/kavya-vishwakarma-ab6012307/',
  instagram: 'https://www.instagram.com/kavyavishwakarma.75/',
  resume: '/assets/documents/Kavya-Vishwakarma-Resume.pdf',
}
export type { Project } from '../types/portfolio'
