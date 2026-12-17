# Rebuild public/models/face.glb from the raw scan with subtle face refinements. Hair untouched.
# /Applications/Blender.app/Contents/MacOS/Blender -b --python model-src/build_head.py -- public/models/face.glb
import bpy, bmesh, sys, math
from mathutils import Vector
OUT=sys.argv[sys.argv.index("--")+1]
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath="/Users/shardulshinde/Projects/personal-website/model-src/face-scan.glb")
face=[o for o in bpy.context.scene.objects if o.type=='MESH'][0]
bpy.context.view_layer.objects.active=face; face.select_set(True)
bpy.ops.object.transform_apply(location=True,rotation=True,scale=True)
g=lambda p,c,r: math.exp(-((p-c).length_squared)/(r*r))
bm=bmesh.new(); bm.from_mesh(face.data); bm.normal_update()
def sstep(a,b,t): t=max(0,min(1,(t-a)/(b-a))); return t*t*(3-2*t)
# skin mask: 1 on the face, 0 on hair (above hairline z>0.06, or behind the jaw y>0.035)
skin=lambda p: (1-sstep(0.045,0.06,p.z))*(1-sstep(0.02,0.035,p.y))
orig={v.index:v.co.copy() for v in bm.verts}
for v in bm.verts:  # coords: x right, -y forward, z up (metres)
    p=v.co.copy(); n=v.normal.copy(); x,y,z=p
    if -0.11<z<-0.02:                                   # squarer jaw
        v.co.x*=1+0.10*math.exp(-((z+0.07)/0.022)**2)
    v.co.y-=0.006*g(p,Vector((0,-0.06,-0.085)),0.022)   # chin forward
    v.co.z-=0.003*g(p,Vector((0,-0.06,-0.09)),0.02)     # chin down
    for s in (-1,1):
        v.co+=n*(0.0025*g(p,Vector((s*0.058,-0.04,0.012)),0.018)   # cheekbones
                 -0.0025*g(p,Vector((s*0.05,-0.045,-0.04)),0.016))  # hollow under them
        v.co.y-=0.002*g(p,Vector((s*0.028,-0.052,0.05)),0.015)     # brow
for v in bm.verts:  # blend back to original by skin mask, so hair is untouched
    o=orig[v.index]; v.co=o+(v.co-o)*skin(o)
hair=[v for v in bm.verts if skin(orig[v.index])==0]
print('HAIR verts',len(hair),'max moved',max((v.co-orig[v.index]).length for v in hair))
bm.to_mesh(face.data); bm.free()
bpy.ops.object.shade_smooth()
bpy.ops.export_scene.gltf(filepath=OUT,export_format='GLB',use_selection=True,export_draco_mesh_compression_enable=True,
    export_texcoords=False,export_materials='NONE')
