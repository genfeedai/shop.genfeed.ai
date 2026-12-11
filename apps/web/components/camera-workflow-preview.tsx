import { genfeedAppUrl } from '@/lib/marketplace-api';

const shots = [
  'Full figure',
  'Low angle',
  'Portrait',
  'High angle',
  'Seam',
  'Profile',
  'Overhead',
  'Cuff',
  'Side view',
];

function cameraLink(template: 'fashion-camera-loop' | 'camera-motion-test') {
  const query = new URLSearchParams({
    template,
    utm_campaign: 'fashion-camera-loop',
    utm_medium: 'referral',
    utm_source: 'shop',
    utm_content: template,
  });
  return genfeedAppUrl() + '/onboarding/post-signup?' + query;
}

export default function CameraWorkflowPreview() {
  return (
    <section
      id="fashion-camera-loop"
      aria-labelledby="camera-title"
      className="mb-12 grid items-center gap-8 rounded-2xl border border-white/15 bg-white/5 p-6 sm:p-9 lg:grid-cols-2"
    >
      <div>
        <p className="mb-3 text-xs font-medium uppercase tracking-widest text-white/60">
          Featured workflow · Video
        </p>
        <h2 id="camera-title" className="text-3xl font-semibold tracking-tight">
          Fashion Camera Loop
        </h2>
        <p className="mt-4 max-w-lg text-sm leading-6 text-white/75">
          Start with one photo. Inspect nine views of the same pose, then watch
          the first two camera moves before approving the other seven. The last
          move lands on the opening portrait.
        </p>
        <p className="mt-3 text-sm text-white/60">
          Opening the template is free. A full run reserves credits for all nine
          moves. Test two with three saved stills for a smaller hold.
        </p>
        <div className="mt-6 flex flex-wrap items-center gap-5">
          <a
            href={cameraLink('fashion-camera-loop')}
            className="rounded-lg bg-white px-5 py-3 text-sm font-medium text-black hover:bg-white/90"
          >
            Use in Genfeed
          </a>
          <a
            href={cameraLink('camera-motion-test')}
            className="text-sm underline underline-offset-4"
          >
            Test two moves
          </a>
        </div>
      </div>
      <figure>
        <ol className="grid grid-cols-3 gap-1">
          {shots.map((shot, index) => (
            <li
              key={shot}
              className={`flex aspect-video flex-col justify-between rounded-md p-2 text-xs sm:p-4 sm:text-sm ${index === 2 ? 'bg-white text-black' : 'bg-white/10 text-white'}`}
            >
              <span className="font-mono opacity-60">0{index + 1}</span>
              {shot}
            </li>
          ))}
        </ol>
        <figcaption className="mt-3 text-sm text-white/60">
          Shot order &nbsp; 3 → 1 → 2 → 7 → 8 → 9 → 4 → 5 → 6 → 3
        </figcaption>
      </figure>
    </section>
  );
}
