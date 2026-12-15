import { profile } from "./content";
import { resetView } from "./ui";
import "./hud.css";

export default function Hud() {
  return (
    <div className="hud">
      {/* the name ring (canvas) shows the name; this is the page heading for screen readers */}
      <h1 className="sr-only">
        {profile.first} {profile.last}
      </h1>
      <button className="reset mono" onClick={resetView}>
        Reset view
      </button>
    </div>
  );
}
