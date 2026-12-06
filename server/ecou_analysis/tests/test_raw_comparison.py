import numpy as np
import pytest
from server.ecou_analysis.demo import trace
from server.ecou_analysis.main import analyze
from server.ecou_analysis.variation import compare_attempts
from server.ecou_analysis.calibrate import build_reference


def session(a,b,shape='heart'):
    return {'shape':shape,'device':'mouse','attempts':[{'points':a.tolist()},{'points':b.tolist()}]}


@pytest.mark.parametrize('shape',['circle','heart','star'])
@pytest.mark.parametrize('change',['translate','rotate','scale','deform','open'])
def test_raw_changes_are_preserved(shape,change):
    a=trace(shape); b=a.copy(); start=a[0,:2].copy()
    if change=='translate': b[:,:2]+=[30,40]
    elif change=='rotate': b[:,:2]=(b[:,:2]-start)@np.array([[0,-1],[1,0]])+start
    elif change=='scale': b[:,:2]=(b[:,:2]-start)*1.5+start
    elif change=='deform': b[30:60,0]+=30
    else: b[-15:,0]+=np.linspace(0,40,15)
    result=analyze(session(a,b,shape)); m=result['metrics']['spatial']['memory']; p=result['metrics']['pair']
    assert m['rmse_px']>0
    assert m['score']<100
    assert m['score']==pytest.approx(p['similarity_100'])
    assert m['rmse_px']==pytest.approx(p['rmse_px'])
    assert m['radius_px']==pytest.approx(analyze(session(a,a,shape))['metrics']['spatial']['memory']['radius_px'])
    if change=='translate':
        assert m['rmse_px']==pytest.approx(50)
        assert m['start_relative_rmse_px']==pytest.approx(0,abs=1e-10)
        assert p['aligned_rmse']==pytest.approx(0,abs=1e-10)
    delta=np.asarray(p['error_vectors'])
    assert p['roughness']==pytest.approx(np.linalg.norm(np.diff(delta,n=2,axis=0),axis=1).mean())


def test_copy_and_different_time_density():
    a=trace('heart'); b=a.copy(); b[:,2]*=2
    assert compare_attempts(a,b)['similarity_100']==pytest.approx(100)
    b=np.delete(b,[15,29,30],axis=0)
    assert compare_attempts(a,b)['similarity_100']>98


def test_gap_abstains():
    a=trace('heart'); b=np.delete(a,np.arange(30,75),axis=0)
    result=analyze(session(a,b))
    assert result['metrics']['sampling_gap']
    assert result['metrics']['spatial']['memory'] is None
    assert result['verdict']=='unclear'


def test_old_reference_abstains():
    a=trace('heart'); result=analyze(session(a,a),{'version':1,'groups':{'heart:mouse':{'participants':100,'bands':{}}}})
    assert not result['calibrated']
    assert build_reference([])['version']==2
