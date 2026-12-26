import { createFlow } from './flow.js';

let flow;
let size = '';

onmessage = ({ data: { pair, width, height, a, b } }) => {
  if (size !== `${width}x${height}`) {
    size = `${width}x${height}`;
    flow = createFlow(width, height);
  }
  const way = flow.between(a, b);
  postMessage({ pair, way }, way ? [way.buffer] : []);
};
