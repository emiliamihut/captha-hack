import numpy as np
import pytest
from server.ecou_analysis.templates import ideal_shape
from server.ecou_analysis.preprocessing import prepare, resample_xy
from server.ecou_analysis.main import analyze


def trace(shape="circle", n=128):
    return np.column_stack((ideal_shape(shape, n)*200 + [300, 200], np.linspace(0, 2000, n)))


@pytest.mark.parametrize("shape", ["circle", "heart", "star"])
def test_template(shape):
    xy = ideal_shape(shape)
    assert xy.shape == (128, 2)
    assert np.allclose(xy[0], xy[-1])
    assert np.isfinite(xy).all()


def test_resampling_and_repeated_positions():
    xy = resample_xy([[0, 0], [0, 0], [10, 0]], 11)
    assert np.allclose(xy[:, 0], np.arange(11))


def test_invalid_trace():
    with pytest.raises(ValueError):
        prepare(np.zeros((8, 3)))


def test_exact_copy():
    a = trace().tolist()
    result = analyze({"attempts": [{"points": a}, {"points": a}]})
    assert result["metrics"]["pair"]["mean_error"] == 0
    assert result["verdict"] == "unclear"


def test_different_sizes():
    a = trace(n=64)
    b = trace(n=128)
    b[:, :2] = (b[:, :2] - b[0, :2]) * 1.2 + b[0, :2]
    result = analyze({"attempts": [{"points": a}, {"points": b}]})
    assert result["metrics"]["pair"]["mean_error"] > 0.01


def test_timestamps():
    a = trace()
    a[5, 2] = -1
    with pytest.raises(ValueError):
        prepare(a)

from server.ecou_analysis.demo import fixture
from server.ecou_analysis.pressure import pressure_metrics
from server.ecou_analysis.kinematics import motion_metrics
from server.ecou_analysis.calibrate import build_reference
import json


def test_geometry_circle():
    result=analyze(fixture('circle','copy'))
    assert result['metrics']['geometry'][0]['circularity'] > .99
    assert result['metrics']['geometry'][0]['template_error'] < .001
    assert result['metrics']['pair']['exact_copy'] is True


def test_pressure_missing():
    a={'points':trace().tolist()}
    assert not pressure_metrics(a)['available']


def test_mouse_default_pressure():
    a={'pointerType':'mouse','points':[dict(x=x,y=y,t=t,pressure=.5) for x,y,t in trace()]}
    assert not pressure_metrics(a)['available']
    assert analyze({'shape':'circle','attempts':[a,a]})['metrics']['pair']['mean_error']==0


def test_pen_pressure():
    a={'pointerType':'pen','points':[dict(x=x,y=y,t=t,pressure=.3+.3*i/127) for i,(x,y,t) in enumerate(trace())]}
    assert pressure_metrics(a)['available']
    assert pressure_metrics(a)['std']>0


def test_duplicate_timestamps():
    a=trace(); a[:,2]=0
    assert motion_metrics(a)['mean_speed'] is None
    result=analyze({'attempts':[{'points':a.tolist()}]*2})
    json.dumps(result,allow_nan=False)
    assert result['verdict']=='unclear'


def test_noise_rougher_than_scale():
    a=analyze(fixture('circle','scaled'))['metrics']['pair']
    b=analyze(fixture('circle','noisy'))['metrics']['pair']
    assert b['roughness']>a['roughness']


def test_third_attempt():
    s=fixture('star','scaled'); s['attempts'].append(s['attempts'][0])
    assert analyze(s)['metrics']['third']['error_1_3']==0


def test_calibration_no_fake_humans():
    s=fixture('circle','scaled'); s['kind']='human'; s['device']='mouse'; s['participantId']='one'
    ref=build_reference([s]*20)
    assert ref['groups']['circle:mouse']['participants']==1
    assert analyze(s,ref)['calibrated'] is False


def test_legacy_shapes():
    s=fixture('circle','copy'); s['challenge']['shape']='eight'
    assert analyze(s)['metrics']['geometry'][0]['template_error'] is None


def test_json_finite():
    for shape in ('circle','heart','star'):
        for kind in ('copy','scaled','noisy'):
            json.dumps(analyze(fixture(shape,kind)),allow_nan=False)
