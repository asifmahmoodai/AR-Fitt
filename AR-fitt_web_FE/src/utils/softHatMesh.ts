import * as T from 'three';

export function makeSoftHat(style: 'picnic' | 'wool', crownColor: string, brimColor: string) {
  const picnic = style === 'picnic';
  const group = new T.Group();
  const fabric = new T.MeshStandardMaterial({ color: crownColor, roughness: .96, side: T.DoubleSide });
  const trim = new T.MeshStandardMaterial({ color: brimColor, roughness: .94, side: T.DoubleSide });
  const crownProfile = picnic
    ? [[.53,.01],[.535,.10],[.53,.24],[.49,.36],[.39,.46],[.22,.51],[0,.53]]
    : [[.551,-.12],[.557,-.02],[.55,.12],[.54,.28],[.48,.43],[.38,.57],[.24,.66],[.10,.68],[0,.68]];
  const crown = new T.LatheGeometry(crownProfile.map(([radius, height]) => new T.Vector2(radius, height)), 96);
  const vertices = crown.attributes.position;
  for (let i = 0; i < vertices.count; i++) {
    const x = vertices.getX(i), y = vertices.getY(i), z = vertices.getZ(i);
    const angle = Math.atan2(z, x);
    const ripple = picnic ? .009 * Math.cos(angle * 9) : .020 * Math.cos(angle * 7 + y * 5) + .008 * Math.cos(angle * 27);
    vertices.setXYZ(i, x * (1 + ripple), y, z * (.83 + ripple) - .07);
  }
  crown.computeVertexNormals();
  group.add(new T.Mesh(crown, fabric));
  const bandProfile = picnic
    ? [[.527,.08],[.545,.005],[.64,-.06],[.73,-.125],[.76,-.17]]
    : [[.553,-.14],[.569,-.115],[.578,-.02],[.578,.075],[.559,.094]];
  const band = new T.LatheGeometry(bandProfile.map(([radius, height]) => new T.Vector2(radius, height)), 128);
  const edge = band.attributes.position;
  for (let i = 0; i < edge.count; i++) {
    const x = edge.getX(i), y = edge.getY(i), z = edge.getZ(i);
    const fold = picnic ? .014 * Math.cos(Math.atan2(z, x) * 24) : .005 * Math.cos(Math.atan2(z, x) * 36);
    edge.setXYZ(i, x * (1 + fold), y + fold, z * (.87 + fold) - .07);
  }
  band.computeVertexNormals();
  group.add(new T.Mesh(band, trim));
  if (picnic) {
    const bow = new T.Group();
    for (const side of [-1, 1]) {
      const loop = new T.Mesh(new T.SphereGeometry(1, 16, 12), trim);
      loop.scale.set(.095,.059,.026);
      loop.position.set(side * .076, .005, 0);
      loop.rotation.z = side * .23;
      bow.add(loop);
      const tail = new T.Mesh(new T.PlaneGeometry(.047,.25), trim);
      tail.rotation.z = side * .24;
      tail.position.set(side * .035,-.125,-.01);
      bow.add(tail);
    }
    const knot = new T.Mesh(new T.SphereGeometry(.035, 12, 8), fabric);
    bow.add(knot);
    bow.position.set(-.385,.04,.277);
    bow.rotation.y = -.67;
    group.add(bow);
  }
  return { group, fabric, trim };
}
