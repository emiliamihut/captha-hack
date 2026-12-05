import numpy as np
import pytest
from server.ecou_analysis.demo import trace
from server.ecou_analysis.variation import compare_attempts
from server.ecou_analysis.spatial_score import observed_outline, ideal_comparison, speed_variability


@pytest.mark.parametrize('shape', ['circle','heart','star'])
def test_geometry_and_motion_are_independent(shape):
    a = trace(shape)
    def score(data):
        return ideal_comparison(observed_outline(data),shape)['score']
    slowed = a.copy()
    slowed[:,2] *= 2
    assert score(slowed) == pytest.approx(score(a))
    assert score(a) > 99
    assert speed_variability(a,a) == pytest.approx(0)
    assert speed_variability(a,slowed) == pytest.approx(100/3)
    assert score(a[:65]) < score(a)
    distorted = a.copy()
    distorted[30:65,:2] += [35,18]
    assert score(distorted) < score(a)
    noisy = a.copy()
    noisy[:,:2] += np.random.default_rng(42).normal(0,4,(len(a),2))
    assert score(noisy) < score(a)


@pytest.mark.parametrize('shape', ['circle','heart','star'])
def test_alignment(shape):
    a = trace(shape)
    copy = compare_attempts(a,a)
    assert copy['similarity_100'] == 100
    assert copy['temporal']['dtw_total'] == 0
    b = a.copy()
    b[:,:2] = 1.4 * b[:,:2] @ np.array([[0,-1],[1,0]]) + [23,45]
    b[:,2] *= 2
    pair = compare_attempts(a,b)
    assert pair['aligned_rmse'] < 1e-10
    assert pair['similarity_100'] < 100
    assert pair['duration_ratio'] == pytest.approx(2)
    b = np.delete(b,[15,29,30],axis=0)
    b = np.insert(b,12,b[12],axis=0)
    b[35:48,0] += 18
    pair = compare_attempts(a,b)
    assert pair['aligned_rmse'] > 0
    assert len(pair['error_vectors']) == 128
    assert all(abs(i-j)<=16 for i,j in pair['temporal']['path'])
    with pytest.raises(ValueError,match='sampling gap'):
        compare_attempts(a,np.delete(b,np.arange(30,75),axis=0))
