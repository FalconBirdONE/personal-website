import { Vector2 } from "three";

// state shared by the HUD (writes) and the bust (reads every frame), kept outside React so navigating never
// re-renders or remounts the canvas
export const ui = {
  open: false, // a section panel is open: bust docks left
  focus: new Vector2(), // hovered/focused nav direction, (0,0) = none
  side: 1, // which side the card opens on: 1 right (bust docks left), -1 left (bust docks right)
  ring: 0, // name ring: 0 base ring under the bust .. 1 straight line at the top (tweened by the HUD)
  lookY: 0, // world y the camera is aimed at (written by the camera rig, read by the ring)
  morph: 0, // 0 home .. 1 docked; tweened by the GSAP master timeline (Hud), read every frame by the bust
  bustX: 0, // bust centre on screen in CSS px (written by the bust, read by the timing check)
  zoom: 1, // camera distance vs. the landing (1); the burst zooms in, the title strip divides it back out
  rise: 0, // eased 0..1: the name ring rising into the title bar (Ring writes it; the search bar collapses in step)
  intro: 1, // load-in: 1 = particles scattered above the frame .. 0 = assembled into the face
  reset: false, // ease the camera back to the default pose
};

// landing: bust centre height on screen, fraction of the viewport from the top. The camera frames the bust
// here (PointBust) and the corner arrows aim here (Hud); below it the name ring sits as the bust's base.
// the bust's home yaw (radians): the face looks screen-left. The name ring tilts about the same axis.
export const HEAD_YAW = -0.68;

export const BUST_Y = 0.52; // ponytail: lowered from 0.46 to clear the search bar

export const resetView = () => {
  ui.reset = true;
};
