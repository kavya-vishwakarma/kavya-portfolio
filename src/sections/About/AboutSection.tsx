export function AboutSection() {
  return (
    <section id="about" className="about section-cream" aria-labelledby="about-title">
      <div className="about__topline"><span>The person behind the words</span><span>Curiosity is a practice.</span></div>
      <div className="about__layout">
        <div className="about__images">
          <figure className="about__portrait">
            <img src="/assets/images/Kavya-4.webp" alt="Kavya Vishwakarma smiling in a seated portrait" loading="lazy" />
            <figcaption>Always looking for the story beneath the surface.</figcaption>
          </figure>
          <figure className="about__secondary">
            <img src="/assets/images/Kavya-2.webp" alt="Kavya Vishwakarma outdoors beneath a tree" loading="lazy" />
            <figcaption>Somewhere between a question and an idea.</figcaption>
          </figure>
        </div>
        <div className="about__copy">
          <p className="eyebrow">The person behind the words</p>
          <h2 id="about-title">Behind every good idea, there’s a <em>curious mind.</em></h2>
          <div className="about__body">
            <p>I’m Kavya Vishwakarma, a Public Relations and Advertising professional with a passion for storytelling, creative communication and the power of ideas.</p>
            <p>My work moves across copywriting, content creation, scriptwriting, public relations and digital marketing. I enjoy understanding brands, exploring different perspectives and finding creative ways to communicate their stories.</p>
            <p>From developing campaign concepts to writing scripts, managing digital content and exploring audience behaviour, I believe good communication begins with understanding people.</p>
            <p>I don’t just like writing words. I like understanding what they need to say, why they need to be said and who needs to hear them.</p>
          </div>
          <a className="text-link text-link--dark" href="#expertise">A little about how I work <span aria-hidden="true">↓</span></a>
        </div>
      </div>
      <span className="about__index">03 / 07</span>
    </section>
  )
}
