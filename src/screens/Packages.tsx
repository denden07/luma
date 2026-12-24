import { useState } from 'react';
import { Link } from 'react-router-dom';
import { cameraPrice } from '../utils/packagePricing';
import logo from '../assets/madetogetherlogo-transparent.png';
import './Packages.css';

const tiers = [
  ['Up to 150', '₱199'],
  ['151–250', '₱249'],
  ['251–500', '₱399'],
  ['501–1,000', '₱599'],
  ['1,001–1,500', '₱799'],
  ['1,501–2,000', '₱999'],
];

export default function Packages() {
  const [guests, setGuests] = useState('30');
  const [photos, setPhotos] = useState('20');
  const guestCount = Number(guests);
  const photoCount = Number(photos);
  const valid = Number.isSafeInteger(guestCount) && Number.isSafeInteger(photoCount) &&
    guestCount >= 1 && photoCount >= 1;
  const capacity = valid ? guestCount * photoCount : null;
  const price = valid ? cameraPrice(guestCount, photoCount) : null;

  return <main className="packages-page">
    <header className="packages-header">
      <Link to="/host/login" aria-label="Made Together host login"><img src={logo} alt="Made Together" /></Link>
      <Link to="/host/login">Host login</Link>
    </header>
    <section className="packages-intro">
      <p className="packages-eyebrow">MADE FOR YOUR MOMENTS</p>
      <h1>A little more magic for your big day.</h1>
      <p>Explore the right package for your celebration.</p>
      <p className="packages-notice" role="status">Online ordering is not available yet.</p>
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
        <a href="#camera-calculator">Calculate camera price</a>
      </article>
      <article className="package-card package-featured">
        <span className="package-badge">Best value</span>
        <h2>Complete Wedding Bundle</h2>
        <p className="package-price">₱499 <span>one-time</span></p>
        <ul><li>Everything in Wedding Website</li><li>Everything in Disposable Camera</li><li>Guest management</li><li>Seating arrangement</li><li>Party raffle games</li></ul>
        <p>Includes 30 guests × 20 photos each.</p>
      </article>
    </section>
    <section className="camera-calculator" id="camera-calculator">
      <div>
        <p className="packages-eyebrow">FIND YOUR FIT</p>
        <h2>Disposable camera calculator</h2>
        <p>Total photo capacity is guests × photos per guest. Choose the combination that works for your celebration.</p>
        <div className="calculator-inputs">
          <label>Guests<input type="number" min="1" step="1" value={guests} onChange={event => setGuests(event.target.value)} /></label>
          <label>Photos per guest<input type="number" min="1" step="1" value={photos} onChange={event => setPhotos(event.target.value)} /></label>
        </div>
        <div className="calculator-result" aria-live="polite">
          {!valid ? 'Enter a whole number greater than zero for each field.'
            : price === null ? 'For more than 2,000 photos, contact us for a custom quote.'
              : <><span>{capacity?.toLocaleString('en-PH')} total photos</span><strong>₱{price.toLocaleString('en-PH')}</strong></>}
        </div>
      </div>
      <div className="pricing-table-wrap">
        <h3>Camera-only pricing</h3>
        <table><thead><tr><th scope="col">Total photo capacity</th><th scope="col">Price</th></tr></thead>
          <tbody>{tiers.map(([range, amount]) => <tr key={range}><td>{range}</td><td>{amount}</td></tr>)}</tbody>
        </table>
      </div>
    </section>
  </main>;
}
