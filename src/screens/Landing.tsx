import React from 'react';
import { useNavigate } from 'react-router-dom';
import { Camera } from 'lucide-react';
import logo from '../assets/madetogetherlogo-transparent.png';
import './Landing.css';

interface LandingProps {
  eventName?: string;
  coverPhotoUrl?: string;
}

const Landing: React.FC<LandingProps> = ({ eventName = "NINA & ALDRIN'S WEDDING", coverPhotoUrl }) => {
  const navigate = useNavigate();

  const handleStart = () => {
    navigate('./enter-name');
  };

  return (
    <div className={`landing-screen ${coverPhotoUrl ? 'has-cover-photo' : ''}`} style={coverPhotoUrl ? { backgroundImage: `url(${coverPhotoUrl})` } : undefined}>
      {coverPhotoUrl && <div className="landing-cover-scrim" />}
      <div className="landing-content">
        <img className="landing-logo" src={logo} alt="Made Together" width="618" height="415" />

        <h1 className="landing-title handwritten">You're in!</h1>

        <p className="landing-subtitle">
          Get ready to capture the magic of
        </p>

        <p className="event-name editorial">{eventName}</p>

        <p className="landing-description">
          Big smiles, happy tears, and all the moments in between. Let's make memories together!
        </p>

        <button className="primary-button" type="button" onClick={handleStart}>
          <Camera size={19} aria-hidden="true" />
          Let's take photos
        </button>
      </div>
    </div>
  );
};

export default Landing;
