import { Link } from 'react-router-dom';
import logo from '../assets/madetogetherlogo-transparent.png';
import CameraNotes from '../components/CameraNotes';
import './Packages.css';

export default function Packages() {
  return <main className="packages-page">
    <header className="packages-header">
      <Link to="/host/login" aria-label="Made Together host login"><img src={logo} alt="Made Together" /></Link>
      <nav><Link to="/host/login">Host login</Link></nav>
    </header>
    <section className="packages-intro">
      <p className="packages-eyebrow">MADE FOR YOUR MOMENTS</p>
      <h1>A little more magic for your big day.</h1>
      <p>Find the right package for each of your celebrations.</p>
      <Link className="packages-primary-link" to="/host/payment">Choose packages &amp; checkout</Link>
      <p className="packages-checkout-hint">Select multiple packages and quantities on the next page.</p>
    </section>
    <section className="packages-grid" aria-label="Packages">
      <article className="package-card">
        <h2>Digital Wedding Website</h2>
        <p className="package-price">₱299 <span>one-time</span></p>
        <ul><li>Website builder and themes</li><li>Photo gallery</li><li>Event details and maps</li><li>RSVP and invitation management</li><li>Seating and party games</li></ul>
      </article>
      <article className="package-card">
        <h2>Disposable Camera Only</h2>
        <p className="package-price"><span>From </span>₱199</p>
        <p>Based on capacity</p>
        <ul><li>Digital disposable camera</li><li>Guest photo uploads</li><li>Shared event gallery</li><li>Downloadable memories</li></ul>
        <CameraNotes className="package-quality-note" />
      </article>
      <article className="package-card package-featured">
        <span className="package-badge">Best value</span>
        <h2>Complete Wedding Bundle</h2>
        <p className="package-price">₱499 <span>one-time</span></p>
        <ul><li>Everything in Wedding Website</li><li>Everything in Disposable Camera</li><li>Guest management</li><li>Seating arrangement</li><li>Party raffle games</li></ul>
        <p>Includes 30 guests × 20 photos each.</p>
      </article>
    </section>
    <section className="packages-next">
      <h2>Ready to make it yours?</h2>
      <p>Choose quantities, calculate camera pricing, and enter your payment details on the next page. Each package creates one event.</p>
      <Link className="packages-primary-link" to="/host/payment">Choose packages &amp; checkout</Link>
    </section>
  </main>;
}
