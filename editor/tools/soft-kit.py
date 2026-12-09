# The soft kit (assets/soft): pieces sewn once by Blender's cloth simulation for the furniture to scale into its own sizes —
# a bed pillow and a square cushion inflated from two sheets sewn at their edges, a sofa's box cushion inflated with piping
# along its seams, and a made bed's linen dropped together over a mattress: the duvet, its turned-down top and a throw.
#   /Applications/Blender.app/Contents/MacOS/Blender -b -P tools/soft-kit.py -- <out folder>
# Each piece is saved as 16-bit fractions of its box (<name>.bin, then its triangles as 16-bit indices); soft.json gives its
# box in metres as sewn (`size`) and where its box lies in the frame it is drawn in (`box`: the low corner, then the span).
# A lone piece's frame is its own box centred at 0, of size 1. The bed's linen share the mattress's frame: x across the
# mattress and z along it as fractions of its size (the head at -z), y in metres up from its top; so the three keep lying
# on each other at any bed size. Normals are worked out where it is drawn.
import bpy, bmesh, json, math, mathutils, sys
import numpy as np
OUT = sys.argv[sys.argv.index('--') + 1] if '--' in sys.argv else '/tmp/soft'
out = {}
scene = None

def reset():
    global scene
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.frame_start = 1

def cube(name, sx, sy, sz, location=(0, 0, 0), cuts=0):
    bpy.ops.mesh.primitive_cube_add(size=1, location=location)
    o = bpy.context.active_object; o.name = name
    o.scale = (sx, sy, sz); bpy.ops.object.transform_apply(scale=True)
    if cuts:
        bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT')
        bpy.ops.mesh.subdivide(number_cuts=cuts); bpy.ops.object.mode_set(mode='OBJECT')
    return o

def bag(name, sx, sy, n, location=(0, 0, 0), wave=0.0, held=None):
    # two sheets sewn at their edges: the edge vertices are shared, the inside ones a few millimetres apart; `held`: the
    # bottom sheet's vertices inside (x0, y0, x1, y1), in the scene's metres, go in the group 'held'
    ny = max(4, round(n * sy / sx))
    bm = bmesh.new(); top = {}; bottom = {}; holding = []
    for i in range(n + 1):
        for j in range(ny + 1):
            x, y = (i / n - 0.5) * sx, (j / ny - 0.5) * sy
            edge = i in (0, n) or j in (0, ny)
            z = wave * math.sin(x * 4.1 + y * 2.3) * math.cos(y * 3.7 - x * 1.3)
            top[i, j] = bm.verts.new((x, y, z if edge else z + 0.004))
            bottom[i, j] = top[i, j] if edge else bm.verts.new((x, y, z - 0.004))
            if held and not edge:
                x0, y0, x1, y1 = held
                if x0 < x + location[0] < x1 and y0 < y + location[1] < y1:
                    holding.append(bottom[i, j])
    for i in range(n):
        for j in range(ny):
            bm.faces.new((top[i, j], top[i + 1, j], top[i + 1, j + 1], top[i, j + 1]))
            bm.faces.new((bottom[i, j + 1], bottom[i + 1, j + 1], bottom[i + 1, j], bottom[i, j]))
    bm.verts.index_update()
    held_indices = [v.index for v in holding]
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    o = bpy.data.objects.new(name, me); scene.collection.objects.link(o)
    o.location = location
    if held:
        o.vertex_groups.new(name='held').add(held_indices, 1.0, 'REPLACE')
    return o

def collider(o, thickness=0.005):
    o.modifiers.new('Collision', 'COLLISION'); o.collision.thickness_outer = thickness; o.collision.cloth_friction = 10

def cloth(o, mass, bending, quality=10, tension=15, pressure=0.0, volume=0.0, gravity=True):
    bpy.context.view_layer.objects.active = o
    m = o.modifiers.new('Cloth', 'CLOTH'); st = m.settings
    st.quality = quality; st.mass = mass; st.bending_stiffness = bending
    st.tension_stiffness = tension; st.compression_stiffness = tension
    if pressure:
        st.use_pressure = True; st.uniform_pressure_force = pressure
    if volume:
        # filled to a volume, not by a force: a force either flattens under gravity or blows it up like a balloon
        st.use_pressure = True; st.uniform_pressure_force = 0
        st.use_pressure_volume = True; st.target_volume = volume; st.pressure_factor = 5
    if not gravity:
        st.effector_weights.gravity = 0
    m.collision_settings.distance_min = 0.006
    return m

def simulate(o, frames):
    scene.frame_end = frames
    for f in range(1, frames + 1): scene.frame_set(f)
    bpy.context.view_layer.objects.active = o
    bpy.ops.object.modifier_apply(modifier='Cloth')
    scene.frame_set(1)

def smooth(o):
    bpy.context.view_layer.objects.active = o
    m = o.modifiers.new('Smooth', 'SMOOTH'); m.factor = 0.5; m.iterations = 2
    bpy.ops.object.modifier_apply(modifier=m.name)

def thicken(o, metres):
    # a single sheet has one face: thickened, it shows from above and below
    bpy.context.view_layer.objects.active = o
    m = o.modifiers.new('Solidify', 'SOLIDIFY'); m.thickness = metres; m.offset = 1
    bpy.ops.object.modifier_apply(modifier=m.name)

def pipe(o, group, radius):
    # piping: a cord along the edges between the group's vertices, joined into the piece
    index = o.vertex_groups[group].index
    keep = {v.index for v in o.data.vertices if any(g.group == index for g in v.groups)}
    bm = bmesh.new(); bm.from_mesh(o.data); bm.verts.ensure_lookup_table()
    cord = bmesh.new(); copies = {i: cord.verts.new(bm.verts[i].co.copy()) for i in keep}
    for e in bm.edges:
        a, b = e.verts[0].index, e.verts[1].index
        if a in keep and b in keep:
            cord.edges.new((copies[a], copies[b]))
    me = bpy.data.meshes.new('cord'); cord.to_mesh(me); cord.free(); bm.free()
    line = bpy.data.objects.new('cord', me); scene.collection.objects.link(line)
    bpy.ops.object.select_all(action='DESELECT')
    bpy.context.view_layer.objects.active = line; line.select_set(True)
    bpy.ops.object.convert(target='CURVE')
    curve = bpy.context.active_object; curve.data.bevel_depth = radius; curve.data.bevel_resolution = 1
    bpy.ops.object.convert(target='MESH')
    tube = bpy.context.active_object
    tube.select_set(True); o.select_set(True); bpy.context.view_layer.objects.active = o
    bpy.ops.object.join()

def to_three(v):
    # Blender Z up, +Y the head -> three Y up, the head at -Z
    return np.stack([v[:, 0], v[:, 2], -v[:, 1]], 1)

def save(o, name, ratio=1.0, frame=None):
    # frame: (centre, size) in metres, three's axes, that the piece is drawn in; none: its own box
    bpy.context.view_layer.objects.active = o
    if ratio < 1:
        d = o.modifiers.new('Decimate', 'DECIMATE'); d.ratio = ratio; bpy.ops.object.modifier_apply(modifier=d.name)
    bm = bmesh.new(); bm.from_mesh(o.data); bmesh.ops.triangulate(bm, faces=bm.faces[:]); bm.to_mesh(o.data); bm.free()
    me = o.data; me.update()
    v = np.zeros(len(me.vertices) * 3, dtype=np.float32); me.vertices.foreach_get('co', v)
    v = np.array([o.matrix_world @ mathutils.Vector(p) for p in v.reshape(-1, 3)], dtype=np.float64)
    idx = np.zeros(len(me.polygons) * 3, dtype=np.uint32); me.polygons.foreach_get('vertices', idx)
    v = to_three(v)
    lo, hi = v.min(0), v.max(0); size = np.maximum(hi - lo, 1e-6)
    if frame is None:
        box = [-0.5, -0.5, -0.5, 1.0, 1.0, 1.0]
    else:
        centre, extent = np.array(frame[0]), np.array(frame[1])
        low = (lo - centre) / extent
        box = [*low.round(5).tolist(), *(size / extent).round(5).tolist()]
    unit = np.clip(np.round((v - lo) / size * 65535), 0, 65535).astype(np.uint16)
    assert len(v) < 65536
    with open(f'{OUT}/{name}.bin', 'wb') as f:
        f.write(unit.tobytes()); f.write(idx.astype(np.uint16).tobytes())
    out[name] = {'size': size.round(4).tolist(), 'box': box, 'vertices': int(len(v)), 'indices': int(len(idx))}
    print(name, out[name], flush=True)

# a bed pillow, 70 x 50
reset()
p = bag('pillow', 0.70, 0.50, 48)
cloth(p, mass=0.15, bending=0.3, quality=12, pressure=1.4, gravity=False)
simulate(p, 30); smooth(p)
save(p, 'pillow', 0.5)

# a square cushion, 48 x 48: its corners pinched, the creases running in from them
reset()
q = bag('square', 0.48, 0.48, 40)
cloth(q, mass=0.15, bending=0.5, quality=12, pressure=1.4, gravity=False)
simulate(q, 30); smooth(q)
save(q, 'square', 0.5)

# a sofa's box cushions, piped along their top and bottom seams: a seat (72 x 60 x 14), firm, its top nearly flat; a back
# cushion (72 x 55 x 18), plumper, its faces swelling and creasing at the corners
def box_cushion(name, sx, sy, sz, tension, bending, pressure):
    reset()
    c = cube(name, sx, sy, sz, cuts=22)
    eps = 1e-4
    seam = c.vertex_groups.new(name='seam')
    seam.add([v.index for v in c.data.vertices
              if abs(abs(v.co.z) - sz / 2) < eps and (abs(abs(v.co.x) - sx / 2) < eps or abs(abs(v.co.y) - sy / 2) < eps)],
             1.0, 'REPLACE')
    cloth(c, mass=0.3, bending=bending, quality=12, tension=tension, pressure=pressure, gravity=False)
    simulate(c, 25); smooth(c)
    pipe(c, 'seam', 0.005)
    save(c, name, 0.5)

box_cushion('cushion', 0.72, 0.60, 0.14, tension=60, bending=4, pressure=1.0)
box_cushion('back', 0.72, 0.55, 0.18, tension=25, bending=2, pressure=1.8)

def lift(o, metres):
    # moved out along its normals: what lies on another clear of it after both are smoothed and thinned out
    bpy.context.view_layer.objects.active = o
    m = o.modifiers.new('Lift', 'DISPLACE'); m.direction = 'NORMAL'; m.mid_level = 0; m.strength = metres
    bpy.ops.object.modifier_apply(modifier=m.name)

# a made bed: a 160 x 200 mattress 20 high (its top at z 0, the head at +y) on a frame 3 cm wider each way, 24 high;
# a duvet filled to its loft dropped over it from the foot to below the pillows, its top turned down, a throw across the foot
reset()
mattress = cube('mattress', 1.6, 2.0, 0.2, (0, 0, -0.1)); collider(mattress)
frame = cube('frame', 1.66, 2.1, 0.24, (0, 0.02, -0.32)); collider(frame)
# its bottom held where it lies on the mattress, as friction holds it: left free, it slides off the foot by what hangs
duvet = bag('duvet', 2.2, 1.72, 56, (0, -0.33, 0.012), held=(-0.72, -0.92, 0.72, 0.3))
cloth(duvet, mass=0.4, bending=0.15, volume=0.18).settings.vertex_group_mass = 'held'
simulate(duvet, 90)
collider(duvet, 0.004)
# the turned-down top: a sheet as wide as the duvet dropped across its head end, thickened to the duvet's own loft
bpy.ops.mesh.primitive_grid_add(x_subdivisions=90, y_subdivisions=14, size=1, location=(0, 0.2, 0.12))
fold = bpy.context.active_object; fold.name = 'fold'
fold.scale = (2.2, 0.3, 1); bpy.ops.object.transform_apply(scale=True)
cloth(fold, mass=0.4, bending=1)
simulate(fold, 60)
lift(fold, 0.006)
thicken(fold, 0.035)
bpy.ops.mesh.primitive_grid_add(x_subdivisions=80, y_subdivisions=28, size=1, location=(0, -0.7, 0.32))
throw = bpy.context.active_object; throw.name = 'throw'
throw.scale = (2.4, 0.7, 1); bpy.ops.object.transform_apply(scale=True)
for v in throw.data.vertices: v.co.z += 0.01 * math.sin(v.co.x * 5.3 + v.co.y * 3.1)
cloth(throw, mass=0.25, bending=2)
simulate(throw, 60)
lift(throw, 0.012)
thicken(throw, 0.008)
bed_frame = ((0, 0, 0), (1.6, 1, 2.0))
for piece, ratio in ((duvet, 0.4), (fold, 0.5), (throw, 0.5)):
    smooth(piece)
    save(piece, piece.name, ratio, bed_frame)

json.dump(out, open(f'{OUT}/soft.json', 'w'), indent=1)
print('kit done', flush=True)
