"""DL-64: fog on a picture placed beside the map.  The DM paints it; a Player never receives the covered parts."""
import base64
import io

from PIL import Image

import fog
from conftest import q
from test_map_images import put


def mask(cols, rows, value=0xff):
    return base64.b64encode(bytes([value]) * fog.packed_len(cols, rows)).decode()


def setup(camp, make_user):
    dm, cid = camp
    player = make_user(); dm.add_member(cid, player)
    mid = dm.new_map(cid, 'Hall', 1000, 800)
    d = put(dm, cid, mid, 400, 300).get_json()
    return dm, player, cid, mid, d, f'/campaigns/{cid}/api/maps/{mid}/drawings'


def test_a_player_gets_only_the_painted_out_copy(camp, make_user):
    dm, player, cid, mid, d, api = setup(camp, make_user)
    assert player.json(f"{api}/{d['id']}/fog", {'cols': 16, 'rows': 12, 'mask': mask(16, 12)}).status_code == 403
    assert dm.json(f"{api}/{d['id']}/fog", {'cols': 16, 'rows': 12, 'mask': mask(16, 12)}).status_code == 200
    seen = player.get(api).get_json()[0]
    assert 'path' not in seen['data'] and d['data']['path'] not in seen['url'] and seen['data']['fog']['cols'] == 16
    img = Image.open(io.BytesIO(player.get(seen['url']).data)).convert('RGB')
    assert all(abs(a - b) < 8 for a, b in zip(img.getpixel((200, 150)), fog.FOG_RGB))
    original = Image.open(io.BytesIO(dm.get(f"{api}/{d['id']}/image").data)).convert('RGB')
    assert any(abs(a - b) >= 8 for a, b in zip(original.getpixel((200, 150)), fog.FOG_RGB))
    assert dm.get(api).get_json()[0]['data']['path'] == d['data']['path']


def test_a_player_cannot_lift_or_remove_the_fog(camp, make_user):
    dm, player, cid, mid, d, api = setup(camp, make_user)
    dm.json(f"{api}/{d['id']}/fog", {'cols': 16, 'rows': 12, 'mask': mask(16, 12)})
    assert player.json(f"{api}/{d['id']}/update", {'data': {}}).status_code == 200
    assert player.json(f"{api}/{d['id']}/delete").status_code == 403
    assert player.json(f'{api}/clear').status_code == 200
    assert [x['data']['fog']['cols'] for x in dm.get(api).get_json()] == [16]


def test_clearing_and_bad_input(camp, make_user):
    dm, player, cid, mid, d, api = setup(camp, make_user)
    url = f"{api}/{d['id']}/fog"
    assert dm.json(url, {'cols': 9999, 'rows': 12, 'mask': ''}).status_code == 400
    assert dm.json(url, {'cols': 16, 'rows': 12, 'mask': 'AA=='}).status_code == 400
    dm.json(url, {'cols': 16, 'rows': 12, 'mask': mask(16, 12)})
    assert dm.json(url, {'cols': 16, 'rows': 12, 'mask': mask(16, 12, 0)}).status_code == 200
    assert 'fog' not in dm.get(api).get_json()[0]['data']
    assert 'path' in player.get(api).get_json()[0]['data']
