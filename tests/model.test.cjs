const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { test } = require('node:test');

const html = fs.readFileSync(
  path.join(__dirname, '../internal/server/web/index.html'),
  'utf8',
);
const scripts = [...html.matchAll(/<script defer src="\/([^"]+)"><\/script>/g)]
  .map(([, file]) => new vm.Script(
    fs.readFileSync(path.join(__dirname, '../internal/server/web', file), 'utf8'),
    { filename: file },
  ));

function model(code, storage = { getItem: () => null, setItem() {} }) {
  const elements = new Map();
  const element = () => ({
    addEventListener(type, handler) { this[type] = handler; },
    focus() {},
    getBoundingClientRect: () => ({ left: 0, top: 0 }),
    setPointerCapture() {},
    hasPointerCapture: () => false,
    setAttribute() {},
    querySelectorAll: () => [],
    querySelector: element,
    classList: { toggle() {}, remove() {} },
    clientWidth: 970,
    clientHeight: 792,
    dataset: {},
  });
  const document = {
    documentElement: { dataset: {} },
    addEventListener(type, handler) { this[type] = handler; },
    querySelector: () => null,
    querySelectorAll: () => [],
    getElementById(id) {
      if (!elements.has(id)) elements.set(id, element());
      return elements.get(id);
    },
  };
  const helpers = `
    const wall=(id,x,y,width,depth,rotation)=>({
      id,type:'wall',x,y,width,depth,rotation,height:null
    });
    const box=(id,x,y,w,h,d)=>[
      wall(id+'N',x,y,w,d,0),wall(id+'E',x+w,y,h,d,90),
      wall(id+'S',x+w,y+h,w,d,180),wall(id+'W',x,y+h,h,d,270)
    ];
  `;
  const context = vm.createContext({
    document,
    window: { addEventListener() {}, matchMedia: element },
    localStorage: storage,
    clearTimeout() {},
    setTimeout() {},
  });
  for (const script of scripts) script.runInContext(context);
  return vm.runInContext(helpers + code, context);
}

test('wall thickness changes produce a step in the room boundary', () => {
  const area = model(`
    const walls=[
      wall('north-left',0,0,100,10,0),
      wall('north-right',100,0,400,40,0),
      ...box('outer',0,0,500,400,20).slice(1)
    ];
    computeRooms(walls,[])[0].area;
  `);
  assert.ok(Math.abs(area - (90 * 385 + 390 * 370)) < 1e-7);
});

test('nested rooms count their shared wall only once', () => {
  const data = model(`
    const walls=[
      ...box('outer',0,0,1000,800,20),
      ...box('inner',300,250,400,300,20),
      wall('divider',500,250,300,20,90)
    ];
    const result=computeRooms(walls,[]);
    const exteriorRoom=result.reduce((a,b)=>a.area>b.area?a:b);
    ({
      rooms:result.length,
      holes:exteriorRoom.holes.length,
      area:exteriorRoom.area
    });
  `);
  assert.equal(data.rooms, 3);
  assert.equal(data.holes, 1);
  assert.ok(Math.abs(data.area - (980 * 780 - 420 * 320)) < 1e-7);
});

test('overlapping openings fail and touching openings pass', () => {
  const setup = `
    const plan=emptyProject();
    const host=wall('host',0,0,500,20,0);
    const door={
      id:'door',type:'door',width:90,wallId:'host',offset:100,
      hinge:'start',swing:1
    };
    const windowObject={...door,id:'window',type:'window',offset:190};
    syncOpening(door,host);
    syncOpening(windowObject,host);
    plan.structure=[host,door,windowObject];
  `;
  assert.equal(model(setup + 'validateProject(plan).structure.length;'), 3);
  assert.throws(() =>
    model(
      setup + `
    windowObject.offset=189;
    syncOpening(windowObject,host);
    validateProject(plan);
  `,
    ), /überlappen/);
  assert.equal(
    model(
      setup + `
    windowObject.offset=180;
    syncOpening(windowObject,host);
    const oldDraft=copy(plan);
    validateProject(plan,oldDraft);
    windowObject.offset=185;
    syncOpening(windowObject,host);
    validateProject(plan,oldDraft).structure.length;
  `,
    ),
    3,
  );
});

test('project undo and redo restore their respective views', () => {
  const result = model(`
    fitPlan();
    const original=viewport.x;
    const distant=emptyProject();
    distant.structure.push(wall('far',25000,25000,500,20,0));
    loadProject(distant);
    const imported=viewport.x;
    history(past,future);
    const undone=viewport.x;
    history(future,past);
    ({original,imported,undone,redone:viewport.x});
  `);
  assert.notEqual(result.original, result.imported);
  assert.equal(result.undone, result.original);
  assert.equal(result.redone, result.imported);
});

test('fit ignores hidden shapes', () => {
  const result = model(`
    const initialZoom=()=>{fitPlan();return viewport.zoom;};
    project.structure.push(wall('host',0,0,500,20,0));
    createObject('shape',xy(100,100));
    project.settings.layers.shapes=false;
    const before=initialZoom();
    layout().objects[0].x=50000;
    ({before,after:initialZoom()});
  `);
  assert.equal(result.after, result.before);
});

test('boundary walls with unknown thickness support openings', () => {
  const result = model(`
    project.structure=box('unknown',0,0,500,400,null);
    project.structure[0].height=245;
    createObject('door',xy(200,0));
    const door=getObject(selected), host=project.structure[0];
    const valid=validateProject(project);
    ({area:rooms()[0].area,depth:door.depth,height:valid.structure[0].height,
      wallMark:wallShape(host,[door],false)});
  `);
  assert.ok(Math.abs(result.area - 500 * 400) < 1e-7);
  assert.equal(result.depth, null);
  assert.equal(result.height, 245);
  assert.match(result.wallMark, /M0 0H155.*M245 0H500/s);
});

test('legacy exports migrate objects and layer visibility', () => {
  const result = model(`
    const old=emptyProject();
    old.version=1;
    old.settings.layers={structure:true,utilities:true,furniture:false};
    const legacyWall=wall('north',0,0,500,20,0);
    delete legacyWall.height;
    old.structure.push(legacyWall);
    const footprint={x:45,y:50,width:90,depth:60,rotation:0};
    old.utilities.push({id:'power',type:'outlet',...footprint});
    old.layouts[0].objects.push({id:'bed',type:'bed',...footprint});
    const plan=validateProject(migrateProject(old));
    ({
      version:plan.version,
      height:plan.structure[0].height,
      hidden:!plan.settings.layers.shapes,
      kind:plan.utilities[0].kind,
      shape:plan.layouts[0].objects[0].shape
    });
  `);
  assert.deepEqual({ ...result }, {
    version: 3,
    height: null,
    hidden: true,
    kind: 'outlet',
    shape: 'rectangle',
  });
});

test('new projects are empty and legacy symbols revert to the connection type', () => {
  const result = model(`
    const count=currentObjects().length;
    createObject('connection',xy(100,100));
    const object=getObject(selected);
    object.kind='outlet';
    object.iconPath='M4 12h16 M12 4v16';
    const marker=validateProject(migrateProject(project)).utilities[0];
    ({count, hasPath:'iconPath' in marker, form:$('inspector').innerHTML,
      standard:utilityShape(marker,false).includes(icons.outlet)});
  `);
  assert.equal(result.count, 0);
  assert.equal(result.hasPath, false);
  assert.equal(result.standard, true);
  assert.doesNotMatch(result.form, /iconPath|SVG-Pfad/);
});

test('a stale draft leaves the other tab’s saved changes intact', async () => {
  let stored = null;
  let writes = 0;
  const storage = {
    getItem: () => stored,
    setItem(_, value) {
      stored = value;
      writes++;
    },
  };
  await model('save(); storageQueue;', storage);
  const stale = model(`async () => {
    createObject('connection',xy(100,50));
    await storageQueue;
    return {
      status:$('save-state').textContent,
      local:project.utilities.length
    };
  }`, storage);
  await model(`
    createObject('shape',xy(200,100));
    storageQueue;
  `, storage);
  const result = await stale();
  assert.equal(result.status, 'Speicherkonflikt');
  assert.equal(result.local, 1);
  assert.equal(JSON.parse(stored).layouts[0].objects.length, 1);
  assert.equal(JSON.parse(stored).utilities.length, 0);
  assert.equal(writes, 2);
});

test('openings reject wall junctions regardless of wall thickness', () => {
  for (const depth of [null, 20]) {
    const result = model(`
      project.structure=[
        wall('host',0,0,500,20,0),
        wall('divider',200,0,200,${depth},90)
      ];
      createObject('door',xy(200,0));
      const afterConflict=project.structure.length;
      const message=$('toast').textContent;
      createObject('door',xy(350,0));
      ({afterConflict,message,afterValid:project.structure.length});
    `);
    assert.equal(result.afterConflict, 2);
    assert.match(result.message, /über einem Wandanschluss/);
    assert.equal(result.afterValid, 3);
  }
});

test('height data round-trips and openings fit a known wall height', () => {
  const result = model(`
    const host=wall('host',0,0,500,20,0);
    host.height=245;
    project.structure.push(host);
    createObject('window',xy(200,0));
    const win=getObject(selected);
    win.height=125;
    win.sillHeight=120;
    createObject('connection',xy(100,100));
    getObject(selected).mountingHeight=35;
    const exported=validateProject(copy(project));
    win.sillHeight=121;
    let message;
    try {validateProject(project);} catch (error) {message=error.message;}
    ({win:exported.structure[1],utility:exported.utilities[0],message});
  `);
  assert.equal(result.win.height, 125);
  assert.equal(result.win.sillHeight, 120);
  assert.equal(result.utility.mountingHeight, 35);
  assert.match(result.message, /über die Wandhöhe/);
});

test('scientific notation from JSON can be edited in the properties', () => {
  const value = model(`(() => {
    const input=numberInput('x','X (cm)',1.5e-7);
    return parseNumber(input.match(/value="([^"]*)"/)[1]);
  })()`);
  assert.equal(value, 1.5e-7);
  assert.throws(() => model('parseNumber("1e999");'), /gültige Zahl/);
});

test('group moves and duplicates preserve relative positions', () => {
  const result = model(`
    createObject('shape',xy(100,100));
    const first=getObject(selected);
    first.x=103.5;
    createObject('shape',xy(290,200));
    const second=getObject(selected);
    toggleShape(first.id);
    const group=copy(selectedShapes());
    gesture={mode:'move-group',origin:xy(0,0),shapes:group};
    dragObject(xy(23,39));
    gesture=null;
    const moved=copy(selectedShapes());
    duplicateShapes();
    const copies=copy(selectedShapes());
    history(past,future);
    ({group,moved,copies,afterUndo:layout().objects.length});
  `);
  for (let i = 0; i < 2; i++) {
    assert.equal(result.moved[i].x - result.group[i].x, 20);
    assert.equal(result.moved[i].y - result.group[i].y, 40);
    assert.equal(result.copies[i].x - result.moved[i].x, 310);
    assert.equal(result.copies[i].y - result.moved[i].y, 0);
    assert.notEqual(result.copies[i].id, result.group[i].id);
  }
  assert.equal(result.afterUndo, 2);
});

test('marquee selects enclosed shapes and extends the selection', () => {
  const result = model(`
    createObject('shape',xy(140,120));
    createObject('shape',xy(340,120));
    createObject('shape',xy(450,120));
    const area=selectionRect(xy(410,170),xy(70,80));
    selectInRect(area,false);
    const enclosed=selectedShapes().map(o=>o.x);
    selectInRect(selectionRect(xy(400,85),xy(510,155)),true);
    const extended=selectedShapes().map(o=>o.x);
    project.settings.layers.shapes=false;
    selectInRect(area,false);
    ({enclosed,extended,hidden:selectedShapes().length});
  `);
  assert.deepEqual([...result.enclosed], [140, 340]);
  assert.deepEqual([...result.extended], [140, 340, 450]);
  assert.equal(result.hidden, 0);
});

test('connection markers keep position and height without dimensions', () => {
  const result = model(`
    const old=emptyProject();
    old.version=2;
    old.utilities.push({
      id:'socket',type:'connection',kind:'outlet',x:135,y:220,rotation:90,
      mountingHeight:45,iconPath:'M4 12h16',width:200,depth:60
    });
    const parsed=validateProject(migrateProject(old));
    const marker=parsed.utilities[0];
    const label=utilityShape(marker,false);
    ({version:parsed.version,marker, label, points:objectPoints(marker)});
  `);
  assert.equal(result.version, 3);
  assert.deepEqual({ ...result.marker }, {
    id: 'socket', type: 'connection', kind: 'outlet', x: 135, y: 220,
    rotation: 90, mountingHeight: 45,
  });
  assert.match(result.label, /translate\(135 220\) rotate\(90\)/);
  assert.equal(result.points.length, 1);
});

test('interactive IDs survive HTML normalization', () => {
  const result = model(`(() => {
    const id = 'a' + String.fromCharCode(13,0,0xD800) + 'b';
    const attribute = idAttribute(id);
    return {
      markup:objectAttrs({id},true),
      same:readId(attribute.replaceAll('&quot;','"'))===id,
      unicode:escapeText('Tür 😀')
    };
  })()`);
  assert.equal(result.same, true);
  assert.match(result.markup, /\\r\\u0000\\ud800/);
  assert.equal(result.unicode, 'Tür 😀');
});

test('mouse selection supports wall starts, partial enclosure and toggles', () => {
  const result = model(`
    project.structure.push(wall('host',0,0,500,20,0));
    createObject('shape',xy(140,120));
    createObject('shape',xy(340,120));
    const [first,second]=layout().objects;
    selectObject();
    setTool('select',true);
    function mouse(id,x,y,options={}) {
      return {
        button:0, pointerId:1, clientX:x, clientY:y, preventDefault(){},
        target:{
          closest:selector=>selector==='[data-object]'
            ? {dataset:{object:JSON.stringify(id)}} : null,
          classList:{contains:()=>false}
        }, ...options
      };
    }
    function click(event) {
      canvas.pointerdown(event);
      canvas.pointerup(event);
    }
    canvas.pointerdown(mouse('host',100,0));
    canvas.pointermove(mouse(null,350,125));
    canvas.pointerup(mouse(null,350,125));
    const count=selectedShapes().length;
    click(mouse(first.id,140,120));
    const remaining=selected;
    click(mouse(first.id,140,120));
    const added=selectedShapes().length;
    setTool('select');
    click(mouse(second.id,340,120,{metaKey:true}));
    const removed=selected===first.id && selectedShapes().length===1;
    click(mouse(second.id,340,120,{ctrlKey:true}));
    [count,remaining===second.id,added,removed,selectedShapes().length,project.structure[0].y];
  `);
  assert.deepEqual([...result], [2, true, 2, true, 2, 0]);
});

test('opening properties measure to the first edge, including after resizing', () => {
  for (const type of ['door', 'window']) {
    const result = model(`
      project.structure.push(wall('host',236,-10,277,11,90));
      project.settings.snap=false;
      createObject('${type}',xy(236,48));
      const cut=getObject(selected);
      cut.width=82;
      cut.offset=58;
      syncOpening(cut,getObject('host'));
      inspector();
      const distanceField=()=>$('inspector').innerHTML
        .match(/name="edgeDistance"[^>]*value="([^"]*)"/)[1];
      const initial=distanceField();
      class FormData {
        constructor(fields) { return new Map(Object.entries(fields)); }
      }
      function apply(width,edgeDistance) {
        $('object-form').submit({preventDefault(){},currentTarget:{
          name:'',height:'',sillHeight:'',hinge:'end',swing:'1',width,edgeDistance
        }});
        return [distanceField(),getObject(selected).offset,getObject(selected).y];
      }
      [initial,...apply('82','58'),...apply('90,5','58'),...apply('82','0')];
    `);
    assert.deepEqual([...result], ['17','58',99,89,'58',103.25,93.25,'0',41,31]);
  }
});

test('windows only mark the opening while doors retain swing controls', () => {
  const result = model(`
    project.structure.push(wall('host',0,0,500,20,0));
    createObject('window',xy(120,0));
    const win=getObject(selected);
    const controls=$('inspector').innerHTML;
    const offsets=objectPoints(win).map(p=>Math.abs(p.y));
    createObject('door',xy(350,0));
    ({controls,extent:Math.max(...offsets),doorControls:$('inspector').innerHTML,
      markup:openingShape(win,true)+openingShape(win,false),
      door:openingShape(getObject(selected),true)});
  `);
  assert.equal(result.extent, 10);
  assert.match(result.markup, /class="frame"/);
  assert.doesNotMatch(result.markup, /class="swing"/);
  assert.doesNotMatch(result.controls, /Anschlag|Öffnungsseite/);
  assert.match(result.doorControls, /Öffnungsseite/);
  assert.match(result.door, /class="swing"/);
});

test('dragging either wall endpoint keeps openings and the opposite end fixed', () => {
  const result = model(`
    project.settings.snap=false;
    project.structure.push(wall('host',100,100,400,20,90));
    createObject('window',xy(100,300));
    const win=getObject(selected);
    selectObject('host');
    const grips=selectionMarkup();
    function drag(side,y,to) {
      const event={
        button:0, pointerId:1, clientX:100, clientY:y, preventDefault(){},
        target:{
          closest:selector=>selector==='[data-resize]' ? {dataset:{resize:side}} : null,
          classList:{contains:()=>false}
        }
      };
      canvas.pointerdown(event);
      for (const clientY of [(y+to)/2,to]) {
        canvas.pointermove({...event,clientX:139,clientY});
      }
      canvas.pointerup({...event,clientY:to});
      const host=getObject('host');
      return [host.y,host.width,wallEnd(host).y,getObject(win.id).offset,getObject(win.id).y];
    }
    const startDrag=drag('start',100,50);
    const endDrag=drag('end',500,600);
    const shortened=drag('start',50,450);
    const limited=drag('end',600,250);
    ({grips,startDrag,endDrag,shortened,limited});
  `);
  assert.match(result.grips, /data-resize="start"/);
  assert.match(result.grips, /data-resize="end"/);
  assert.deepEqual([...result.startDrag], [50, 450, 500, 250, 300]);
  assert.deepEqual([...result.endDrag], [50, 550, 600, 250, 300]);
  assert.deepEqual([...result.shortened], [240, 360, 600, 60, 300]);
  assert.deepEqual([...result.limited], [240, 120, 360, 60, 300]);
});

test('wall dimension side survives export and can be undone', () => {
  const result = model(`
    project.structure.push(wall('host',0,0,400,20,0));
    selectObject('host');
    refresh();
    const initial=scene(false);
    $('flip-dimension').onclick();
    const flipped=scene(false);
    const saved=validateProject(copy(project)).structure[0];
    history(past,future);
    ({initial,flipped,saved,restored:scene(false)===initial});
  `);
  assert.match(result.initial, /M0 -35H400/);
  assert.match(result.flipped, /M0 35H400/);
  assert.equal(result.saved.dimensionFlipped, true);
  assert.equal(result.saved.rotation, 0);
  assert.equal(result.restored, true);
});

test('Shift constrains wall drawing and nearby endpoints snap off the grid', () => {
  const result = model(`
    project.structure.push(wall('target',203,0,100,20,90));
    setTool('wall');
    place(xy(0,0));
    const horizontal=wallPoint(xy(201,4),true);
    const vertical=wallPoint(xy(7,102),true);
    const diagonal=wallPoint(xy(106,94),true);
    place(xy(201,4),true);
    const drawn=project.structure.at(-1);
    selectObject(drawn.id);
    drawn.width=150;
    gesture={original:copy(drawn),before:copy(project),resizeSide:'end'};
    resizeWall(drawn,xy(48,1));
    [horizontal.x,horizontal.y,Math.round(vertical.x),Math.round(vertical.y),
      Math.round(diagonal.x),Math.round(diagonal.y),drawn.width];
  `);
  assert.deepEqual([...result], [203, 0, 0, 100, 100, 100, 203]);
});

test('Alt-drag duplicates a group once and cancellation restores the originals', () => {
  const result = model(`
    createObject('shape',xy(100,100));
    createObject('shape',xy(300,100));
    const [first,second]=layout().objects;
    toggleShape(first.id);
    const down={
      button:0, altKey:true, pointerId:1, clientX:100, clientY:100,
      preventDefault(){},
      target:{
        closest:key=>key==='[data-object]'
          ? {dataset:{object:JSON.stringify(first.id)}} : null,
        classList:{contains:()=>false}
      }
    };
    canvas.pointerdown(down);
    canvas.pointerup(down);
    const clickCount=layout().objects.length;
    canvas.pointerdown(down);
    canvas.pointermove({...down,clientY:180});
    canvas.pointercancel(down);
    const cancelCount=layout().objects.length;
    canvas.pointerdown(down);
    canvas.pointermove({...down,clientY:250});
    canvas.pointermove({...down,clientY:300});
    canvas.pointerup({...down,clientY:300});
    const positions=layout().objects.map(shape=>shape.y).join(',');
    const group=selectedShapes().length;
    history(past,future);
    [clickCount,cancelCount,positions,group,layout().objects.length];
  `);
  assert.deepEqual([...result], [2, 2, '100,100,300,300', 2, 2]);
});

test('a 10 cm wall closes the stepped inside edges in either direction', () => {
  const result = model(`
    project.structure = [
      wall('bottom',50,650,440,null,0), wall('left',50,650,373,null,270),
      wall('right',490,650,660,null,270), wall('top',490,-10,248.7,null,180),
      wall('step',241.3,-10,277,null,90)
    ];
    setTool('wall');
    $('wall-depth').value='10';
    const ends = [xy(50,277), xy(241.3,267)];
    const areas=[];
    for (const pair of [ends, ends.slice().reverse()]) {
      place(pair[0]);
      place(pair[1]);
      const added=project.structure.at(-1);
      areas.push(added.width, Math.round(added.y), Math.round(rooms()[0]?.area));
      added.depth=9;
      areas.push(rooms().length);
      project.structure.pop();
    }
    areas;
  `);
  const expected = [191.3, 272, Math.round(440 * 373 + 248.7 * 287), 0];
  assert.deepEqual([...result], [...expected, ...expected]);
});

test('partition touching both inner faces splits a room without extending it', () => {
  const result = model(`
    const partition=wall('partition',250,10,380,10,90);
    const walls=[...box('outer',0,0,500,400,20),partition];
    const split=computeRooms(walls,[]);
    partition.width-=1;
    [split.length,round(split[0].area),computeRooms(walls,[]).length];
  `);
  assert.deepEqual([...result], [2, 235 * 380, 1]);
});

test('Ctrl-drag bypasses the grid and arrows move the wall with its window', () => {
  const result = model(`
    Object.assign(viewport,{x:0,y:0,zoom:1});
    project.structure.push(wall('host',0,0,500,20,0));
    createObject('window',xy(120,0));
    const win=getObject(selected);
    const event={
      pointerId:1,button:0,clientX:30,clientY:0,ctrlKey:true,preventDefault(){},
      target:{
        closest:key=>key==='[data-object]' ? {dataset:{object:'"host"'}} : null,
        classList:{contains:()=>false}
      }
    };
    canvas.pointerdown(event);
    canvas.pointermove({...event,clientY:7});
    document.keyup({key:'Control'});
    const snapped = win.y;
    document.keydown({...event,key:'Control'});
    canvas.pointerup({...event,clientY:7});
    document.keyup({key:'Control'});
    const key={target:{closest:()=>null},preventDefault(){}};
    document.keydown({...key,key:'ArrowDown'});
    document.keydown({...key,key:'ArrowRight',shiftKey:true});
    const moved=[snapped,win.x,win.y,getObject('host').y,project.settings.snap];
    history(past,future);
    [...moved,getObject('host').x,getObject('host').y];
  `);
  assert.deepEqual([...result], [10,130,8,8,true,0,8]);
});

test('ends embedded at different depths in a 15 cm wall close the room', () => {
  const result = model(`
    const closing = wall('closing',50,273,200,15,0);
    const walls = [
      wall('bottom',50,650,440,null,0), wall('left',50,650,373,null,270),
      wall('right',490,650,660,null,270), wall('top',490,-10,248.7,null,180),
      wall('step',241.3,-10,277,null,90), closing
    ];
    const room = computeRooms(walls,[]);
    const checks = [room.length, room[0]?.contains(xy(100,281)),
      room[0]?.contains(xy(100,280))];
    closing.y = 275; // The upper end now misses the wall by 0.5 cm.
    checks.push(computeRooms(walls,[]).length);
    closing.y = 269; // The lower end now misses by 0.5 cm.
    checks.push(computeRooms(walls,[]).length);
    checks;
  `);
  assert.deepEqual([...result], [1,true,false,0,0]);
});

test('theme follows the system until overridden and persists outside the plan', () => {
  const values = new Map();
  const storage = {
    getItem: key => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
  };
  const result = model(`
    const before = JSON.stringify(project);
    const root = document.documentElement.dataset;
    const initial = theme.value;
    systemTheme.matches = true;
    systemTheme.change();
    const automatic = root.theme;
    theme.value = 'light';
    theme.onchange();
    systemTheme.change();
    const override = root.theme;
    theme.value = 'dark';
    theme.onchange();
    [initial, automatic, override, before === JSON.stringify(project)];
  `, storage);
  assert.deepEqual([...result], ['system', 'dark', 'light', true]);
  assert.equal(model('document.documentElement.dataset.theme', storage), 'dark');
});
